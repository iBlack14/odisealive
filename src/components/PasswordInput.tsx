import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  isEn?: boolean;
}

/** Password input with a built-in visibility toggle button. */
export function PasswordInput({ isEn = false, className = '', ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? (isEn ? 'Hide password' : 'Ocultar contraseña') : isEn ? 'Show password' : 'Mostrar contraseña'}
        title={visible ? (isEn ? 'Hide password' : 'Ocultar contraseña') : isEn ? 'Show password' : 'Mostrar contraseña'}
        className="absolute inset-y-0 right-0 px-3 inline-flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
