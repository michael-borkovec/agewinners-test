/**
 * Keeps password visibility independent for each authentication field.
 * Preserves native form behavior and password-manager autocomplete.
 */
"use client";

import { useState, type ComponentPropsWithoutRef } from "react";

type PasswordInputProps = Omit<ComponentPropsWithoutRef<"input">, "type"> & {
  wrapperClassName?: string;
};

export default function PasswordInput({
  className = "",
  wrapperClassName = "",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const action = visible ? "Skrýt heslo" : "Zobrazit heslo";

  return (
    <span className={`relative block min-w-0 ${wrapperClassName}`}>
      <input
        {...props}
        type={visible ? "text" : "password"}
        spellCheck={false}
        autoCapitalize="none"
        className={`${className} w-full !pr-20 [&::-ms-reveal]:hidden`}
      />
      <button
        type="button"
        aria-label={action}
        aria-controls={props.id}
        title={action}
        disabled={props.disabled}
        onClick={() => setVisible((previous) => !previous)}
        className="absolute inset-y-0 right-8 inline-flex w-11 items-center justify-center rounded-lg text-slate-600 hover:text-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.5" />
          {!visible && (
            <>
              <path d="M4 3l16 18" stroke="white" strokeWidth="4" />
              <path d="M4 3l16 18" />
            </>
          )}
        </svg>
      </button>
    </span>
  );
}
