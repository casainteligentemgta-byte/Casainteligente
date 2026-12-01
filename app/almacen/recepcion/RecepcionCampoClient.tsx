'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowLeftRight,
  Camera,
  FileText,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import ReprocesarRecepcionesSinCompra from '@/components/almacen/ReprocesarRecepcionesSinCompra';
import { toast } from 'sonner';
import BuscadorMaterialCampo, { type MaterialCampoOpcion } from '@/components/almacen/BuscadorMaterialCampo';
import SelectorMaterialObraRecepcion from '@/components/almacen/SelectorMaterialObraRecepcion';
import { ProcurementDocumentAttach } from '@/components/almacen/ProcurementDocumentAttach';
import UbicacionInventarioSelect from '@/components/almacen/UbicacionInventarioSelect';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSyncSubmitLock } from '@/hooks/useSyncSubmitLock';
import { apiUrl } from '@/lib/http/apiUrl';
import { loadCatalogoProyectosApp } from '@/lib/proyectos/proyectosUnificados';
import type { BorradorRecepcionTelegramPayload } from '@/lib/almacen/recepcionBorradorTelegram';
import type { LineaRecepcionCampoInput, TipoRecepcionCampo } from '@/lib/almacen/recepcionCampoTypes';
import {
  ETIQUETA_FORMA_INGRESO,
  FORMAS_INGRESO_RECEPCION,
  formaIngresoDefaultDesdeVista,
  type FormaIngresoRecepcion,
} from '@/lib/almacen/formaIngresoRecepcion';
import { createClient } from '@/lib/supabase/client';
import { uploadRecepcionCampoDocument } from '@/lib/almacen/uploadRecepcionCampoDocument';

type VistaRecepcion =
  | 'ingreso_manual'
  | 'transito'
  | 'nota_entrega'
  | 'emergencia'
  | 'prestamo'
  | 'reprocesar';
type TipoIngresoManual = 'nota_entrega' | 'emergencia' | 'prestamo';

type ProyectoOpt = { id: string; nombre: string };

type PendienteCanal = {
  id: string;
  estado: string;
  chat_label: string | null;
  proyecto_id: string | null;
  ubicacion_destino_id: string | null;
  purchase_invoice_id: string | null;
  document_file_name: string | null;
  extracted: Record<string, unknown> | null;
  created_at: string;
};

type LineaForm = {
  key: string;
  material_id: string;
  nombre: string;
  unidad: string;
  cantidad: string;
  forma_ingreso: FormaIngresoRecepcion;
  soporteFile: File | null;
  soporte_storage_path?: string | null;
  soporte_file_name?: string | null;
  soporte_mime_type?: string | null;
};

const modoBtn =
  'flex min-h-[84px] min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-3 text-center text-[10px] font-black leading-tight transition backdrop-blur-xl sm:gap-2 sm:px-2 sm:py-4 sm:text-xs';
const panelClass =
  'rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-xl overflow-visible';
const inputClass =
  'w-full rounded-xl border border-white/10 bg-[#0A0A0F] px-4 py-3 text-sm text-zinc-100 outline-none transition focus:border-[#FF9500]/50 focus:ring-2 focus:ring-[#FF9500]/20';
const selectClass = inputClass;

function lineKey(): string {
  return `ln-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function extraerProveedor(extracted: Record<string, unknown> | null): string {
  if (!extracted) return '—';
  const n = extracted.supplier_name ?? extracted.proveedor;
  return String(n ?? '—').trim() || '—';
}

function parseVistaInicial(tab: string | null): VistaRecepcion {
  if (tab === 'transito') return 'transito';
  if (tab === 'emergencia') return 'emergencia';
  if (tab === 'nota') return 'nota_entrega';
  if (tab === 'prestamo') return 'prestamo';
  if (tab === 'reprocesar') return 'reprocesar';
  return 'ingreso_manual';
}

function modoBtnClass(active: boolean, emergencia?: boolean): string {
  if (!active) {
    return 'border-white/10 bg-white/[0.04] text-zinc-400 hover:border-white/20 hover:text-zinc-200';
  }
  if (emergencia) {
    return 'border-amber-500/60 bg-amber-500/15 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.12)]';
  }
  return 'border-[#FF9500]/60 bg-[#FF9500]/15 text-[#FF9500] shadow-[0_0_24px_rgba(255,149,0,0.12)]';
}

function extraerNumero(extracted: Record<string, unknown> | null): string {
  if (!extracted) return '—';
  return String(extracted.invoice_number ?? extracted.numero ?? '—').trim() || '—';
}

function tituloFormularioIngreso(vista: VistaRecepcion): string {
  if (vista === 'emergencia') return 'Ingreso de emergencia (sin documentos)';
  if (vista === 'nota_entrega') return 'Nota de entrega sin factura fiscal';
  if (vista === 'prestamo') return 'Préstamo / transferencia (sin compra)';
  return 'Ingreso manual de materiales';
}

function etiquetaOrigenRecepcion(vista: VistaRecepcion): string {
  if (vista === 'emergencia') return 'Origen: emergencia';
  if (vista === 'nota_entrega') return 'Origen: nota de entrega';
  if (vista === 'ingreso_manual') return 'Origen: ingreso manual';
  if (vista === 'prestamo') return 'Origen: préstamo / transferencia';
  return '';
}

function RecepcionCargando() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center bg-[#0A0A0F] text-sm text-zinc-500">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF9500]" />
      Cargando recepción…
    </div>
  );
}

export default function RecepcionCampoClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const [montado, setMontado] = useState(false);
  const { isSubmitting, runLocked } = useSyncSubmitLock();
  const pendienteDestacadoRef = useRef<HTMLLIElement | null>(null);

  const pendienteDestacado = searchParams.get('pendiente')?.trim() || '';
  const tabInicial = searchParams.get('tab');
  const borradorTokenInicial = searchParams.get('borrador')?.trim() || '';
  const [vista, setVista] = useState<VistaRecepcion>(() => parseVistaInicial(tabInicial));
  const [borradorToken, setBorradorToken] = useState(borradorTokenInicial);
  const [cargandoBorrador, setCargandoBorrador] = useState(Boolean(borradorTokenInicial));
  const [borradorTelegram, setBorradorTelegram] = useState(false);
  const [borradorTipo, setBorradorTipo] = useState<TipoRecepcionCampo | null>(null);
  const [recepcionYaRegistrada, setRecepcionYaRegistrada] = useState<string | null>(null);
  const [soporteTelegramPath, setSoporteTelegramPath] = useState<string | null>(null);
  const [soporteTelegramNombre, setSoporteTelegramNombre] = useState<string | null>(null);
  const tipoIngreso: TipoIngresoManual =
    vista === 'emergencia' ? 'emergencia' : vista === 'prestamo' ? 'prestamo' : 'nota_entrega';
  const [origenPrestamoUbicacionId, setOrigenPrestamoUbicacionId] = useState('');
  const [origenPrestamoTexto, setOrigenPrestamoTexto] = useState('');
  const [cantidadNueva, setCantidadNueva] = useState('1');
  const [materialObraId, setMaterialObraId] = useState('');
  const [materialObraSel, setMaterialObraSel] = useState<MaterialCampoOpcion | null>(null);
  const [busquedaGlobalAbierta, setBusquedaGlobalAbierta] = useState(false);

  const [proyectos, setProyectos] = useState<ProyectoOpt[]>([]);
  const [proyectoId, setProyectoId] = useState(searchParams.get('proyectoId')?.trim() || '');
  const [ubicacionId, setUbicacionId] = useState('');
  const [proveedorNombre, setProveedorNombre] = useState('');
  const [numDoc, setNumDoc] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [lineas, setLineas] = useState<LineaForm[]>([]);
  const [lineaEditandoKey, setLineaEditandoKey] = useState<string | null>(null);
  const [editLineaMaterialId, setEditLineaMaterialId] = useState('');
  const [editLineaMaterial, setEditLineaMaterial] = useState<MaterialCampoOpcion | null>(null);
  const [editLineaCantidad, setEditLineaCantidad] = useState('1');
  const [soporteFile, setSoporteFile] = useState<File | null>(null);
  const [ingresandoId, setIngresandoId] = useState<string | null>(null);

  const [pendientes, setPendientes] = useState<PendienteCanal[]>([]);

  useEffect(() => {
    setMontado(true);
  }, []);
  const [loadingPendientes, setLoadingPendientes] = useState(false);

  const tipoManual: TipoRecepcionCampo =
    tipoIngreso === 'emergencia' ? 'emergencia' : tipoIngreso === 'prestamo' ? 'prestamo' : 'nota_entrega';

  const formaIngresoDefault = useMemo(
    () => formaIngresoDefaultDesdeVista(vista === 'emergencia' ? 'emergencia' : vista === 'nota_entrega' ? 'nota_entrega' : 'ingreso_manual'),
    [vista],
  );

  useEffect(() => {
    void loadCatalogoProyectosApp(supabase).then(({ proyectos: lista }) => {
      if (lista.length) setProyectos(lista.map((r) => ({ id: r.id, nombre: r.nombre })));
    });
  }, [supabase]);

  useEffect(() => {
    const token = borradorTokenInicial;
    if (!token) return;

    let cancelado = false;
    setCargandoBorrador(true);

    void (async () => {
      try {
        const res = await fetch(
          apiUrl(`/api/almacen/recepcion/telegram-borrador?token=${encodeURIComponent(token)}`),
          { cache: 'no-store' },
        );
        const json = (await res.json()) as {
          borrador?: BorradorRecepcionTelegramPayload;
          error?: string;
        };
        if (cancelado) return;
        if (!res.ok || !json.borrador) {
          toast.error(json.error ?? 'No se pudo cargar el borrador de Telegram');
          setBorradorToken('');
          return;
        }

        const b = json.borrador;
        if (b.recepcion_registrada_id) {
          setRecepcionYaRegistrada(b.recepcion_registrada_id);
          setBorradorTelegram(true);
          toast.message('Esta recepción ya fue registrada. No repita el ingreso.');
          return;
        }

        setBorradorToken(b.token);
        setBorradorTelegram(true);
        setBorradorTipo(b.tipo);
        const vistaBorrador =
          b.vista ??
          (b.tipo === 'emergencia'
            ? 'emergencia'
            : b.tipo === 'prestamo'
              ? 'prestamo'
              : b.tipo === 'nota_entrega'
                ? 'nota_entrega'
                : 'ingreso_manual');
        setVista(vistaBorrador);
        if (b.proyecto_id) setProyectoId(b.proyecto_id);
        if (b.ubicacion_id) setUbicacionId(b.ubicacion_id);
        setProveedorNombre(b.proveedor_nombre);
        setNumDoc(b.num_doc);
        setObservaciones(b.observaciones);
        if (b.soporte_storage_path) {
          setSoporteTelegramPath(b.soporte_storage_path);
          setSoporteTelegramNombre(b.soporte_file_name ?? 'Soporte Telegram');
        }
        setLineas(
          b.lineas.map((l) => ({
            key: lineKey(),
            material_id: l.material_id,
            nombre: l.nombre,
            unidad: l.unidad,
            cantidad: String(l.cantidad),
            forma_ingreso: l.forma_ingreso ?? formaIngresoDefault,
            soporteFile: null,
            soporte_storage_path: l.soporte_storage_path ?? null,
            soporte_file_name: l.soporte_file_name ?? null,
            soporte_mime_type: l.soporte_mime_type ?? null,
          })),
        );
        toast.success('Datos cargados desde Telegram. Revise y registre aquí o confirme en el bot.');
      } catch (e) {
        if (!cancelado) {
          toast.error(e instanceof Error ? e.message : 'Error al cargar borrador');
          setBorradorToken('');
        }
      } finally {
        if (!cancelado) setCargandoBorrador(false);
      }
    })();

    return () => {
      cancelado = true;
    };
  }, [borradorTokenInicial]);

  const cargarPendientes = useCallback(async () => {
    setLoadingPendientes(true);
    try {
      const res = await fetch(apiUrl('/api/facturas-canal/pendientes?para=transito_ingreso'), {
        cache: 'no-store',
      });
      const json = (await res.json()) as { pendientes?: PendienteCanal[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? 'No se pudieron cargar facturas');
      setPendientes(json.pendientes ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar facturas en tránsito');
      setPendientes([]);
    } finally {
      setLoadingPendientes(false);
    }
  }, []);

  useEffect(() => {
    if (vista === 'transito') void cargarPendientes();
  }, [vista, cargarPendientes]);

  useEffect(() => {
    if (!pendienteDestacado || loadingPendientes || vista !== 'transito') return;
    const t = window.setTimeout(() => {
      pendienteDestacadoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(t);
  }, [pendienteDestacado, loadingPendientes, vista, pendientes.length]);

  function agregarMaterial(m: MaterialCampoOpcion, cantidadOverride?: string) {
    const qty = (cantidadOverride ?? cantidadNueva).trim().replace(',', '.');
    const qtyNum = Number(qty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      toast.error('Indique una cantidad mayor a cero.');
      return;
    }
    const qtyStr = String(qtyNum);

    setLineas((prev) => {
      const existente = prev.find((l) => l.material_id === m.id);
      if (existente) {
        const suma = (Number(existente.cantidad.replace(',', '.')) || 0) + qtyNum;
        toast.message(`${m.name}: cantidad actualizada a ${suma}`);
        return prev.map((l) =>
          l.material_id === m.id ? { ...l, cantidad: String(suma) } : l,
        );
      }
      return [
        ...prev,
        {
          key: lineKey(),
          material_id: m.id,
          nombre: m.name,
          unidad: m.unit,
          cantidad: qtyStr,
          forma_ingreso: formaIngresoDefault,
          soporteFile: null,
        },
      ];
    });
    setCantidadNueva('1');
  }

  function quitarLinea(key: string, nombre: string) {
    if (!confirm(`¿Quitar «${nombre}» de la nota de ingreso?`)) return;
    setLineas((prev) => prev.filter((x) => x.key !== key));
    if (lineaEditandoKey === key) setLineaEditandoKey(null);
  }

  function iniciarEdicionLinea(l: LineaForm) {
    setLineaEditandoKey(l.key);
    setEditLineaMaterialId(l.material_id);
    setEditLineaMaterial({
      id: l.material_id,
      name: l.nombre,
      unit: l.unidad,
      sap_code: null,
    });
    setEditLineaCantidad(l.cantidad);
  }

  function cancelarEdicionLinea() {
    setLineaEditandoKey(null);
    setEditLineaMaterialId('');
    setEditLineaMaterial(null);
    setEditLineaCantidad('1');
  }

  function guardarEdicionLinea() {
    if (!lineaEditandoKey || !editLineaMaterial) {
      toast.error('Seleccione un material válido.');
      return;
    }
    const qtyNum = Number(editLineaCantidad.replace(',', '.'));
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      toast.error('Indique una cantidad mayor a cero.');
      return;
    }

    const duplicado = lineas.find(
      (l) => l.material_id === editLineaMaterial.id && l.key !== lineaEditandoKey,
    );
    if (duplicado) {
      toast.error('Ese material ya está en la nota. Modifique la otra línea o elimínela.');
      return;
    }

    setLineas((prev) =>
      prev.map((l) =>
        l.key === lineaEditandoKey
          ? {
              ...l,
              material_id: editLineaMaterial.id,
              nombre: editLineaMaterial.name,
              unidad: editLineaMaterial.unit,
              cantidad: String(qtyNum),
            }
          : l,
      ),
    );
    cancelarEdicionLinea();
    toast.success('Artículo actualizado.');
  }

  function sincronizarMaterialActualizado(m: MaterialCampoOpcion) {
    setLineas((prev) =>
      prev.map((l) =>
        l.material_id === m.id ? { ...l, nombre: m.name, unidad: m.unit } : l,
      ),
    );
    if (materialObraId === m.id) {
      setMaterialObraSel(m);
    }
  }

  function sincronizarMaterialEliminado(materialId: string) {
    setLineas((prev) => prev.filter((l) => l.material_id !== materialId));
    if (materialObraId === materialId) {
      setMaterialObraId('');
      setMaterialObraSel(null);
    }
    if (editLineaMaterialId === materialId) {
      cancelarEdicionLinea();
    }
  }

  function agregarMaterialSeleccionado() {
    if (!materialObraSel) {
      toast.error('Seleccione un material de la lista de la obra.');
      return;
    }
    agregarMaterial(materialObraSel);
  }

  async function ingresarFacturaAlmacen(p: PendienteCanal) {
    if (isSubmitting) return;
    setIngresandoId(p.id);
    await runLocked(async () => {
      try {
        const res = await fetch(apiUrl(`/api/facturas-canal/pendientes/${p.id}/ingreso-almacen`), {
          method: 'POST',
        });
        const json = (await res.json()) as {
          error?: string;
          success?: boolean;
          yaExistia?: boolean;
          avisos?: string[];
        };
        if (!res.ok) throw new Error(json.error ?? 'No se pudo registrar ingreso');
        toast.success(
          json.yaExistia ? 'Ingreso ya estaba registrado.' : 'Stock ingresado desde factura Telegram.',
        );
        for (const aviso of json.avisos ?? []) {
          toast.warning(aviso, { duration: 8000 });
        }
        router.push('/almacen');
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Error de ingreso');
      } finally {
        setIngresandoId(null);
      }
    });
  }

  async function guardarManual() {
    if (recepcionYaRegistrada) {
      toast.error('Esta recepción ya fue registrada desde Telegram o la app.');
      return;
    }
    if (!proyectoId.trim()) {
      toast.error('Seleccione el proyecto de obra.');
      return;
    }
    if (!ubicacionId.trim()) {
      toast.error('Seleccione el almacén de destino.');
      return;
    }

    const tipoPayloadPreview = borradorTipo ?? tipoManual;
    if (tipoPayloadPreview === 'prestamo' && !origenPrestamoUbicacionId.trim() && !origenPrestamoTexto.trim()) {
      toast.error('Indique el origen del préstamo (almacén/obra o un texto, p. ej. Juan Griego).');
      return;
    }
    if (tipoPayloadPreview === 'nota_entrega' && !proveedorNombre.trim()) {
      toast.error('Indique el proveedor de la nota de entrega.');
      return;
    }
    if (
      tipoPayloadPreview === 'nota_entrega' &&
      !soporteFile &&
      !soporteTelegramPath
    ) {
      toast.error('Adjunte la foto de la nota de entrega.');
      return;
    }

    await runLocked(async () => {
      const draftId = crypto.randomUUID();
      let soporte:
        | { path: string; fileName: string; mimeType: string }
        | null = null;

      if (soporteFile) {
        try {
          soporte = await uploadRecepcionCampoDocument(supabase, draftId, soporteFile);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'No se pudo subir el soporte fotográfico');
          return;
        }
      }

      const lineasPayload: LineaRecepcionCampoInput[] = [];
      for (const l of lineas) {
        const cantidad = Number(l.cantidad.replace(',', '.'));
        if (!Number.isFinite(cantidad) || cantidad <= 0) continue;

        let soportePath = l.soporte_storage_path ?? null;
        let soporteName = l.soporte_file_name ?? null;
        let soporteMime = l.soporte_mime_type ?? null;

        if (l.soporteFile) {
          try {
            const up = await uploadRecepcionCampoDocument(supabase, `${draftId}-${l.key}`, l.soporteFile);
            soportePath = up.path;
            soporteName = up.fileName;
            soporteMime = up.mimeType;
          } catch (e) {
            toast.error(
              e instanceof Error ? e.message : `No se pudo subir foto de «${l.nombre}»`,
            );
            return;
          }
        }

        lineasPayload.push({
          material_id: l.material_id,
          cantidad,
          unidad: l.unidad,
          descripcion: l.nombre,
          forma_ingreso: l.forma_ingreso,
          soporte_storage_path: soportePath,
          soporte_file_name: soporteName,
          soporte_mime_type: soporteMime,
        });
      }

      if (!lineasPayload.length) {
        toast.error('Agregue materiales con cantidad válida.');
        return;
      }

      const origenObs = etiquetaOrigenRecepcion(vista);
      const obsUsuario = observaciones.trim();
      const observacionesPayload =
        [origenObs, obsUsuario].filter(Boolean).join(' · ') || null;

      const tipoPayload = borradorTipo ?? tipoManual;

      const res = await fetch(apiUrl('/api/almacen/recepcion/manual'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proyecto_id: proyectoId,
          ubicacion_id: ubicacionId,
          proveedor_id: null,
          proveedor_nombre:
            proveedorNombre.trim() ||
            (tipoPayload === 'prestamo'
              ? `Préstamo · ${origenPrestamoTexto.trim() || 'origen'}`
              : tipoIngreso === 'emergencia'
                ? 'Proveedor no identificado'
                : ''),
          tipo: tipoPayload,
          num_doc: numDoc.trim() || (tipoIngreso === 'emergencia' || tipoIngreso === 'prestamo' ? 'S/N' : 'S/N'),
          origen_prestamo_ubicacion_id: tipoPayload === 'prestamo' ? origenPrestamoUbicacionId.trim() || null : null,
          origen_prestamo_texto: tipoPayload === 'prestamo' ? origenPrestamoTexto.trim() || null : null,
          lineas: lineasPayload,
          observaciones: observacionesPayload,
          soporte_storage_path: soporte?.path ?? soporteTelegramPath ?? null,
          soporte_file_name: soporte?.fileName ?? soporteTelegramNombre ?? null,
          soporte_mime_type: soporte?.mimeType ?? null,
          borrador_token: borradorToken.trim() || null,
        }),
      });

      const json = (await res.json()) as {
        error?: string;
        recepcion_id?: string;
        ok?: boolean;
        ya_existia?: boolean;
        contabilidad?: { ok: boolean; provisional?: boolean; error?: string };
        prestamo?: { origen?: string; salida_pendiente?: boolean; motivo?: string };
      };

      if (!res.ok) {
        if (res.status === 409 && json.recepcion_id) {
          setRecepcionYaRegistrada(json.recepcion_id);
        }
        toast.error(json.error ?? 'No se pudo registrar la recepción');
        return;
      }

      const msgConta =
        tipoPayload === 'prestamo'
          ? json.prestamo?.salida_pendiente
            ? ` Préstamo: no se creó compra. ${json.prestamo.motivo ?? 'Salida en origen pendiente.'}`
            : ' Préstamo: stock de entrada (y salida en origen si aplica). No se creó compra ni gasto.'
          : json.contabilidad?.ok && json.contabilidad.provisional
            ? ' Compra provisional en contabilidad (concilie cuando llegue la factura fiscal).'
            : json.contabilidad?.ok
              ? ' Registrado también en contabilidad.'
              : json.contabilidad?.error
                ? ` Contabilidad pendiente: ${json.contabilidad.error}`
                : '';

      toast.success(
        `Recepción registrada (${json.recepcion_id?.slice(0, 8) ?? 'OK'}). Stock actualizado en almacén.${msgConta}`,
      );
      if (borradorToken) setBorradorToken('');
      setBorradorTelegram(false);
      router.push('/almacen');
    });
  }

  const modos: { id: VistaRecepcion; label: string; icon: typeof FileText }[] = [
    { id: 'ingreso_manual', label: 'Ingreso manual', icon: Package },
    { id: 'transito', label: 'Facturas en tránsito', icon: FileText },
    { id: 'nota_entrega', label: 'Nota de entrega', icon: Truck },
    { id: 'emergencia', label: 'Emergencia (sin papeles)', icon: Zap },
    { id: 'prestamo', label: 'Préstamo / transferencia', icon: ArrowLeftRight },
    { id: 'reprocesar', label: 'Reprocesar sin compra', icon: RefreshCw },
  ];

  if (!montado || cargandoBorrador) return <RecepcionCargando />;

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0A0A0F]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-4">
          <Link
            href="/almacen"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-zinc-300 hover:text-[#FF9500]"
          >
            <ArrowLeft className="h-4 w-4" />
            Almacén
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-black text-white">Recepción de materiales</h1>
          </div>
          <Link
            href="/almacen/recepcion/reprocesar"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-amber-200 hover:bg-amber-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reprocesar recepciones sin compra
          </Link>
          <Package className="h-8 w-8 text-[#FF9500]/80" aria-hidden />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 pb-24">
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {modos.map((m) => {
            const active = vista === m.id;
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setVista(m.id)}
                className={`${modoBtn} ${modoBtnClass(active, m.id === 'emergencia')}`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="block px-1">{m.label}</span>
              </button>
            );
          })}
        </div>
        {borradorTelegram ? (
          <p
            className={`rounded-xl border px-4 py-3 text-xs ${
              recepcionYaRegistrada
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                : 'border-sky-500/30 bg-sky-500/10 text-sky-200'
            }`}
          >
            {recepcionYaRegistrada
              ? `Recepción ya registrada (${recepcionYaRegistrada.slice(0, 8)}…). No repita el ingreso.`
              : 'Borrador sincronizado desde Telegram. Complete aquí o confirme en el bot; al registrar se guarda en recepciones de campo y actualiza stock.'}
          </p>
        ) : null}
        {vista === 'reprocesar' ? (
          <ReprocesarRecepcionesSinCompra proyectos={proyectos} proyectoIdInicial={proyectoId} />
        ) : vista === 'transito' ? (
          <section className={panelClass}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-white">Facturas precargadas (Telegram)</h2>
              <button
                type="button"
                onClick={() => void cargarPendientes()}
                disabled={loadingPendientes}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:border-[#FF9500]/40"
              >
                Actualizar
              </button>
            </div>

            {loadingPendientes ? (
              <p className="flex items-center gap-2 text-sm text-zinc-500">
                <Loader2 className="h-4 w-4 animate-spin text-[#FF9500]" />
                Cargando…
              </p>
            ) : pendientes.length === 0 ? (
              <p className="text-sm text-zinc-500">No hay facturas en tránsito en este momento.</p>
            ) : (
              <ul className="space-y-3">
                {pendientes.map((p) => {
                  const puedeIngreso =
                    p.estado === 'confirmado' && Boolean(p.purchase_invoice_id) && p.ubicacion_destino_id;
                  const puedeConfirmar = ['extraido', 'aprobado_sistema'].includes(p.estado);
                  const destacado = pendienteDestacado === p.id;
                  return (
                    <li
                      key={p.id}
                      ref={destacado ? pendienteDestacadoRef : undefined}
                      className={`rounded-xl border bg-[#0A0A0F] p-4 ${
                        destacado
                          ? 'border-[#FF9500]/60 shadow-[0_0_24px_rgba(255,149,0,0.15)]'
                          : 'border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-[#FF9500]">
                            {p.estado.replace(/_/g, ' ')}
                          </p>
                          <p className="text-sm font-bold text-white">
                            {extraerNumero(p.extracted)} · {extraerProveedor(p.extracted)}
                          </p>
                          <p className="mt-1 text-xs text-zinc-500">
                            {p.chat_label ?? 'Telegram'} ·{' '}
                            {new Date(p.created_at).toLocaleString('es-VE')}
                          </p>
                        </div>
                        <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                          {p.document_file_name ?? 'documento'}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {puedeConfirmar ? (
                          <Link
                            href={`/contabilidad/compras/telegram/${p.id}`}
                            className="rounded-xl bg-[#FF9500] px-4 py-2.5 text-xs font-black text-black hover:bg-[#FF9500]/90"
                          >
                            Ingreso
                          </Link>
                        ) : puedeIngreso ? (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => {
                              if (isSubmitting) return;
                              void ingresarFacturaAlmacen(p);
                            }}
                            className="rounded-xl bg-[#FF9500] px-4 py-2.5 text-xs font-black text-black hover:bg-[#FF9500]/90 disabled:opacity-50"
                          >
                            {ingresandoId === p.id ? 'Ingresando…' : 'Ingreso'}
                          </button>
                        ) : null}
                        {p.estado === 'aprobado_sistema' ? (
                          <span className="self-center text-xs font-bold text-emerald-400">
                            Fast-Track aplicado
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <section className="space-y-4">
            <div className={panelClass}>
              <h2 className="mb-4 text-sm font-black text-white">{tituloFormularioIngreso(vista)}</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    Proyecto / obra
                  </span>
                  <div className="mt-1.5">
                    <Select
                      value={proyectoId}
                      onValueChange={(id) => {
                        setProyectoId(id);
                        setUbicacionId('');
                        setMaterialObraId('');
                        setMaterialObraSel(null);
                      }}
                      disabled={isSubmitting}
                    >
                      <SelectValue placeholder="Seleccione proyecto…" />
                      <SelectTrigger className={selectClass} />
                      <SelectContent>
                        {proyectos.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.nombre}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    Almacén de ingreso
                  </span>
                  <UbicacionInventarioSelect
                    proyectoId={proyectoId}
                    value={ubicacionId}
                    onChange={setUbicacionId}
                    disabled={isSubmitting || !proyectoId}
                  />
                </label>

                {vista === 'prestamo' ? (
                  <>
                    <label className="block sm:col-span-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                        Origen (obra o almacén del sistema)
                      </span>
                      <div className="mt-1.5">
                        <UbicacionInventarioSelect
                          proyectoId=""
                          value={origenPrestamoUbicacionId}
                          onChange={(id) => {
                            setOrigenPrestamoUbicacionId(id);
                            if (id) setOrigenPrestamoTexto('');
                          }}
                          permitirSinProyecto
                          soloAlmacenes={false}
                          disabled={isSubmitting}
                          placeholder="Elija origen del sistema…"
                        />
                      </div>
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                        O escriba un origen libre
                      </span>
                      <input
                        value={origenPrestamoTexto}
                        onChange={(e) => {
                          setOrigenPrestamoTexto(e.target.value);
                          if (e.target.value.trim()) setOrigenPrestamoUbicacionId('');
                        }}
                        disabled={isSubmitting}
                        placeholder="p. ej. Juan Griego"
                        className={inputClass}
                      />
                      <p className="mt-1 text-[11px] text-zinc-500">
                        El material entra a este almacén. No se crea compra ni gasto. Si el origen no
                        está en el sistema, la salida queda pendiente.
                      </p>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                        Proveedor / transportista
                      </span>
                      <input
                        value={proveedorNombre}
                        onChange={(e) => setProveedorNombre(e.target.value)}
                        disabled={isSubmitting}
                        placeholder={tipoIngreso === 'emergencia' ? 'Opcional' : 'Obligatorio'}
                        required={tipoIngreso !== 'emergencia'}
                        className={inputClass}
                      />
                    </label>

                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                        Nº factura o nota / referencia
                      </span>
                      <input
                        value={numDoc}
                        onChange={(e) => setNumDoc(e.target.value)}
                        disabled={isSubmitting}
                        placeholder="NE-000123"
                        className={inputClass}
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            <div className={panelClass}>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-zinc-500">
                    Artículos a ingresar
                  </h3>
                  <p className="mt-1 text-xs text-zinc-500">
                    Elija materiales de la obra, modifique nombres, borre ítems de la lista o agregue nuevos.
                  </p>
                </div>
                {lineas.length > 0 ? (
                  <span className="rounded-full border border-[#FF9500]/30 bg-[#FF9500]/10 px-2.5 py-1 text-[10px] font-black text-[#FF9500]">
                    {lineas.length} artículo{lineas.length === 1 ? '' : 's'}
                  </span>
                ) : null}
              </div>

              <div className="mb-3 space-y-3">
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    Material de la construcción
                  </span>
                  <div className="mt-1.5">
                    <SelectorMaterialObraRecepcion
                      proyectoId={proyectoId}
                      ubicacionId={ubicacionId}
                      value={materialObraId}
                      onChange={setMaterialObraId}
                      onMaterialSeleccionado={setMaterialObraSel}
                      onMaterialActualizado={sincronizarMaterialActualizado}
                      onMaterialEliminado={sincronizarMaterialEliminado}
                      disabled={isSubmitting || !proyectoId}
                      selectClassName={selectClass}
                      inputClassName={inputClass}
                    />
                  </div>
                </label>

                <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
                  <label className="block">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#FF9500]">
                      Cantidad
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={cantidadNueva}
                      onChange={(e) => setCantidadNueva(e.target.value)}
                      disabled={isSubmitting}
                      className={`${inputClass} py-4 text-center text-xl font-black`}
                      aria-label="Cantidad del artículo"
                    />
                  </label>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={agregarMaterialSeleccionado}
                      disabled={isSubmitting || !proyectoId || !materialObraSel}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF9500]/50 bg-[#FF9500]/15 px-4 py-4 text-sm font-black text-[#FF9500] hover:bg-[#FF9500]/25 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                      Agregar artículo
                    </button>
                  </div>
                </div>
              </div>

              <div className="mb-3">
                <button
                  type="button"
                  onClick={() => setBusquedaGlobalAbierta((v) => !v)}
                  className="text-[10px] font-bold uppercase tracking-wide text-zinc-500 hover:text-zinc-300"
                >
                  {busquedaGlobalAbierta ? '▾ Ocultar catálogo global' : '▸ Buscar en catálogo global'}
                </button>
                {busquedaGlobalAbierta ? (
                  <div className="mt-2">
                    <BuscadorMaterialCampo
                      onSeleccionar={(m) => agregarMaterial(m)}
                      disabled={isSubmitting}
                      placeholder="Buscar en todo el inventario…"
                    />
                  </div>
                ) : null}
              </div>

              <p className="text-[11px] font-bold text-zinc-600">
                Obra → almacén → proveedor → referencia → material, cantidad, forma de ingreso y foto por
                línea. Repita si hay más artículos.
              </p>

              {lineas.length > 0 ? (
                <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#0A0A0F]">
                  <div className="hidden border-b border-white/10 bg-white/[0.03] px-3 py-2 sm:grid sm:grid-cols-[2.5rem_minmax(0,1fr)_9rem_10rem_8rem_auto] sm:gap-3 sm:px-4">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">#</span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                      Material
                    </span>
                    <span className="text-center text-[10px] font-bold uppercase tracking-widest text-[#FF9500]">
                      Cantidad
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                      Forma ingreso
                    </span>
                    <span className="text-center text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                      Foto
                    </span>
                    <span className="text-right text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                      Acciones
                    </span>
                  </div>
                  <ul className="divide-y divide-white/10">
                    {lineas.map((l, idx) => {
                      const editando = lineaEditandoKey === l.key;
                      return (
                        <li key={l.key} className="p-3 sm:px-4">
                          {editando ? (
                            <div className="space-y-3">
                              <p className="text-[10px] font-black uppercase tracking-widest text-[#FF9500]">
                                Modificar artículo {idx + 1}
                              </p>
                              <SelectorMaterialObraRecepcion
                                proyectoId={proyectoId}
                                ubicacionId={ubicacionId}
                                value={editLineaMaterialId}
                                onChange={setEditLineaMaterialId}
                                onMaterialSeleccionado={setEditLineaMaterial}
                                onMaterialActualizado={sincronizarMaterialActualizado}
                                onMaterialEliminado={sincronizarMaterialEliminado}
                                disabled={isSubmitting || !proyectoId}
                                selectClassName={selectClass}
                                inputClassName={inputClass}
                              />
                              <label className="block max-w-xs">
                                <span className="text-[10px] font-bold uppercase text-[#FF9500]">
                                  Cantidad
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  inputMode="decimal"
                                  value={editLineaCantidad}
                                  onChange={(e) => setEditLineaCantidad(e.target.value)}
                                  disabled={isSubmitting}
                                  className={`${inputClass} mt-1.5 py-3 text-center text-lg font-black`}
                                />
                              </label>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={guardarEdicionLinea}
                                  disabled={isSubmitting}
                                  className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-[10px] font-black uppercase text-emerald-200"
                                >
                                  Guardar cambios
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelarEdicionLinea}
                                  disabled={isSubmitting}
                                  className="rounded-lg border border-zinc-700 px-3 py-2 text-[10px] font-bold uppercase text-zinc-400"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2.5rem_minmax(0,1fr)_9rem_10rem_8rem_auto] sm:items-center sm:gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-xs font-black text-zinc-500">
                                {idx + 1}
                              </div>
                              <div className="min-w-0">
                                <p
                                  className="break-words text-sm font-bold leading-snug text-white"
                                  title={l.nombre}
                                >
                                  {l.nombre}
                                </p>
                                <p className="mt-0.5 text-xs text-zinc-500">Unidad: {l.unidad}</p>
                              </div>
                              <label className="block w-full sm:w-auto">
                                <span className="mb-1.5 block text-[10px] font-bold uppercase text-[#FF9500] sm:sr-only">
                                  Cantidad ingresada
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  inputMode="decimal"
                                  value={l.cantidad}
                                  onChange={(e) =>
                                    setLineas((prev) =>
                                      prev.map((x) =>
                                        x.key === l.key ? { ...x, cantidad: e.target.value } : x,
                                      ),
                                    )
                                  }
                                  disabled={isSubmitting}
                                  required
                                  aria-label={`Cantidad de ${l.nombre}`}
                                  className={`${inputClass} w-full py-3 text-center text-lg font-black sm:py-3 sm:text-xl`}
                                />
                              </label>
                              <div className="min-w-0">
                                <span className="mb-1.5 block text-[10px] font-bold uppercase text-zinc-500 sm:sr-only">
                                  Forma de ingreso
                                </span>
                                <Select
                                  value={l.forma_ingreso}
                                  onValueChange={(v) =>
                                    setLineas((prev) =>
                                      prev.map((x) =>
                                        x.key === l.key
                                          ? { ...x, forma_ingreso: v as FormaIngresoRecepcion }
                                          : x,
                                      ),
                                    )
                                  }
                                  disabled={isSubmitting}
                                >
                                  <SelectTrigger className={`${selectClass} h-11 text-xs`} />
                                  <SelectContent>
                                    {FORMAS_INGRESO_RECEPCION.map((f) => (
                                      <SelectItem key={f} value={f}>
                                        {ETIQUETA_FORMA_INGRESO[f]}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="flex flex-col items-start gap-1 sm:items-center">
                                <label className="cursor-pointer rounded-lg border border-white/10 px-2 py-1.5 text-[10px] font-bold text-zinc-300 hover:border-[#FF9500]/40">
                                  <Camera className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                                  {l.soporteFile || l.soporte_storage_path ? 'Cambiar' : 'Adjuntar'}
                                  <input
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="sr-only"
                                    disabled={isSubmitting}
                                    onChange={(e) => {
                                      const file = e.target.files?.[0] ?? null;
                                      setLineas((prev) =>
                                        prev.map((x) =>
                                          x.key === l.key
                                            ? {
                                                ...x,
                                                soporteFile: file,
                                                soporte_storage_path: file ? null : x.soporte_storage_path,
                                              }
                                            : x,
                                        ),
                                      );
                                    }}
                                  />
                                </label>
                                {l.soporteFile ? (
                                  <span className="max-w-[7rem] truncate text-[10px] text-[#FF9500]">
                                    {l.soporteFile.name}
                                  </span>
                                ) : l.soporte_storage_path ? (
                                  <span className="text-[10px] text-emerald-400/90">📷 Telegram</span>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap gap-2 sm:justify-end">
                                <button
                                  type="button"
                                  onClick={() => iniciarEdicionLinea(l)}
                                  disabled={isSubmitting}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-[10px] font-bold text-zinc-300 hover:border-[#FF9500]/40 hover:text-[#FF9500] disabled:opacity-40"
                                >
                                  <Pencil className="h-4 w-4 shrink-0" />
                                  Modificar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => quitarLinea(l.key, l.nombre)}
                                  disabled={isSubmitting}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-2 text-[10px] font-bold text-red-400 hover:bg-red-500/10 disabled:opacity-40"
                                >
                                  <Trash2 className="h-4 w-4 shrink-0" />
                                  Borrar
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-sm text-zinc-500">
                  Aún no hay artículos. Seleccione un material de la obra, indique cantidad y pulse
                  «Agregar artículo».
                </p>
              )}

              {lineas.length > 0 ? (
                <p className="mt-3 text-[11px] font-bold text-zinc-500">
                  Puede modificar cantidad, cambiar material o borrar artículos antes de registrar el
                  ingreso.
                </p>
              ) : null}
            </div>

            <div className={panelClass}>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-widest text-zinc-500">
                <Camera className="h-4 w-4 text-[#FF9500]" />
                Soporte fotográfico general{tipoIngreso === 'emergencia' ? ' (opcional)' : ' (obligatorio en nota)'}
              </h3>
              <p className="mb-3 text-[11px] text-zinc-500">
                {tipoIngreso === 'emergencia'
                  ? 'Cada línea puede llevar su propia foto. Use este adjunto si hay un documento único para todo el ingreso.'
                  : 'La nota de entrega exige foto del papel. Cada línea también puede llevar su propia foto.'}
              </p>
              <ProcurementDocumentAttach
                variant="primary"
                disabled={isSubmitting}
                onSelect={(file) => setSoporteFile(file)}
              />
              {soporteFile ? (
                <p className="mt-2 text-xs font-bold text-[#FF9500]">{soporteFile.name}</p>
              ) : soporteTelegramPath ? (
                <p className="mt-2 text-xs font-bold text-sky-300">
                  📷 {soporteTelegramNombre ?? 'Soporte desde Telegram'}
                </p>
              ) : null}

              <label className="mt-4 block">
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                  Observaciones
                </span>
                <textarea
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  disabled={isSubmitting}
                  rows={2}
                  className={inputClass}
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => void guardarManual()}
              disabled={isSubmitting || Boolean(recepcionYaRegistrada)}
              className="w-full rounded-2xl bg-[#FF9500] py-4 text-base font-black text-black shadow-lg shadow-[#FF9500]/20 hover:bg-[#FF9500]/90 disabled:opacity-50"
            >
              {recepcionYaRegistrada
                ? 'Recepción ya registrada'
                : isSubmitting
                  ? 'Registrando ingreso…'
                  : 'Registrar ingreso y actualizar stock'}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
