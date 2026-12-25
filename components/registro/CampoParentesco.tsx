'use client';

import { PARENTESCOS, PARENTESCO_OTRO, opcionParentesco, textoOtroParentesco } from '@/lib/registro/parentesco';

/**
 * Parentesco: lista (Cónyuge, Hijo(a), …, Otro). Con «Otro» aparece un campo pequeño para especificar.
 * Un valor antiguo escrito a mano que no está en la lista se muestra como «Otro» con ese texto.
 */
export default function CampoParentesco({
  value,
  onChange,
  className,
  inputClassName,
  placeholder = 'Parentesco',
  ariaLabel = 'Parentesco',
  optionClassName,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  inputClassName: string;
  placeholder?: string;
  ariaLabel?: string;
  optionClassName?: string;
}) {
  const opcion = opcionParentesco(value);
  const otro = opcion === PARENTESCO_OTRO;
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <select
        className={inputClassName}
        value={opcion}
        aria-label={ariaLabel}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === PARENTESCO_OTRO ? PARENTESCO_OTRO : v);
        }}
      >
        <option value="" className={optionClassName}>{placeholder}…</option>
        {PARENTESCOS.map((p) => (
          <option key={p} value={p} className={optionClassName}>
            {p}
          </option>
        ))}
        <option value={PARENTESCO_OTRO} className={optionClassName}>Otro</option>
      </select>
      {otro ? (
        <input
          className={inputClassName}
          value={textoOtroParentesco(value)}
          placeholder="Especifica el parentesco"
          aria-label="Especifica el parentesco"
          maxLength={40}
          onChange={(e) => onChange(e.target.value.trim() ? e.target.value : PARENTESCO_OTRO)}
        />
      ) : null}
    </div>
  );
}
