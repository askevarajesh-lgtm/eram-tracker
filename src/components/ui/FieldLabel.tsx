"use client";
import React from "react";

/** Red asterisk shown next to mandatory field labels. */
export function RequiredMark() {
  return (
    <span className="req-star" aria-hidden="true">
      *
    </span>
  );
}

/** Inline field-level validation error message. */
export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <span className="field-error-msg" role="alert">
      {message}
    </span>
  );
}
