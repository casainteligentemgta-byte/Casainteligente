import ImportarTrabajadoresClient from '@/components/rrhh/trabajadores/ImportarTrabajadoresClient';

export const metadata = {
  title: 'Importar trabajadores | RRHH',
  description: 'Carga masiva de trabajadores reales con plantilla y vista previa de errores.',
};

export default function ImportarTrabajadoresPage() {
  return <ImportarTrabajadoresClient />;
}
