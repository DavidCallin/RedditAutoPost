'use client';

import { Select } from './select';
import { useState } from 'react';

interface FormSelectProps {
  name: string;
  defaultValue?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
  required?: boolean;
  className?: string;
}

export function FormSelect({ name, defaultValue = '', options, placeholder, required, className }: FormSelectProps) {
  const [value, setValue] = useState(defaultValue);

  return (
    <Select
      name={name}
      value={value}
      onChange={setValue}
      options={options}
      placeholder={placeholder}
      required={required}
      className={className}
    />
  );
}
