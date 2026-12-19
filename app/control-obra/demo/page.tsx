import ControlObraMobile from '@/components/control-obra/ControlObraMobile';

export const metadata = {
  title: 'Control de obra · demo',
  description: 'Vista móvil de Ejecución y Control de Obra (Casa Inteligente).',
};

/** Preview ~390px: datos mock CCTV / cerco / acceso / domótica, sin sesión. */
export default function ControlObraDemoPage() {
  return (
    <div className="flex min-h-[100dvh] justify-center bg-black">
      <div className="relative h-[100dvh] w-full max-w-[390px] min-w-0 overflow-hidden shadow-2xl">
        <ControlObraMobile rolInicial="direccion" />
      </div>
    </div>
  );
}
