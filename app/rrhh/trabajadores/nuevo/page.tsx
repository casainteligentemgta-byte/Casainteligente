import NuevoTrabajadorClient from '@/components/rrhh/trabajadores/NuevoTrabajadorClient';

export const metadata = {
  title: 'Nuevo trabajador | RRHH',
  description: 'Registro de trabajadores reales con código de cargo del tabulador.',
};

export default function NuevoTrabajadorPage() {
  return <NuevoTrabajadorClient />;
}
