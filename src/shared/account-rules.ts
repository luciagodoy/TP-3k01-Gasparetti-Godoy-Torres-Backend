import {FieldErrors} from './errors';

// Reglas de formato de las cuentas. El frontend aplica las mismas (src/utils/accountRules.js)
// para avisar antes de enviar; las de acá son las que valen.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const PASSWORD_MIN = 8;
// Límite de la columna.
const EMAIL_MAX = 255;

const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOCUMENT_PATTERN = /^[A-Za-z0-9]{6,15}$/;
const PHONE_PATTERN = /^[0-9+()\s-]{6,20}$/;

export interface RegistrationFields {
  username?: unknown;
  email?: unknown;
  password?: unknown;
  phone?: unknown;
  documentNumber?: unknown;
  cityId?: unknown;
}

// Un número (p. ej. un teléfono enviado sin comillas) se toma como texto en vez de descartarse.
export const trimmed = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';

// El email se guarda en minúsculas para que 'Ana@Mail.com' y 'ana@mail.com' sean la misma cuenta.
export const normalizeEmail = (email: unknown): string => trimmed(email).toLowerCase();

// Una función por campo, para usar las mismas reglas en el registro y en las cuentas que
// carga o edita el staff. Devuelven el mensaje de error, o undefined si está bien.

export const usernameError = (value: unknown): string | undefined => {
  const username = trimmed(value);
  if (!username) return 'Ingresá un nombre de usuario.';
  if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
    return `El usuario debe tener entre ${USERNAME_MIN} y ${USERNAME_MAX} caracteres.`;
  }
  return USERNAME_PATTERN.test(username) ? undefined : 'Usá sólo letras, números, punto, guion o guion bajo.';
};

export const emailError = (value: unknown): string | undefined => {
  const email = normalizeEmail(value);
  if (!email) return 'Ingresá tu email.';
  return EMAIL_PATTERN.test(email) && email.length <= EMAIL_MAX ? undefined : 'El email no tiene un formato válido.';
};

export const passwordError = (value: unknown): string | undefined => {
  const password = typeof value === 'string' ? value : '';
  if (!password) return 'Ingresá una contraseña.';
  if (password.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
  return /[A-Za-z]/.test(password) && /[0-9]/.test(password) ? undefined : 'La contraseña debe combinar letras y números.';
};

export const phoneError = (value: unknown): string | undefined => {
  const phone = trimmed(value);
  return !phone || PHONE_PATTERN.test(phone) ? undefined : 'El teléfono sólo puede tener números, espacios, +, - y paréntesis.';
};

export const documentError = (value: unknown): string | undefined => {
  const documentNumber = trimmed(value);
  if (!documentNumber) return 'Ingresá tu documento.';
  return DOCUMENT_PATTERN.test(documentNumber)
    ? undefined
    : 'El documento debe tener entre 6 y 15 letras o números, sin puntos ni espacios.';
};

// El teléfono es opcional: vacío se guarda como null.
export const normalizePhone = (value: unknown): string | null => trimmed(value) || null;

export function validateRegistration(input: RegistrationFields): FieldErrors {
  const cityId = Number(input.cityId);
  const checks: Record<keyof RegistrationFields, string | undefined> = {
    username: usernameError(input.username),
    email: emailError(input.email),
    password: passwordError(input.password),
    phone: phoneError(input.phone),
    documentNumber: documentError(input.documentNumber),
    cityId: Number.isInteger(cityId) && cityId > 0 ? undefined : 'Elegí tu provincia y ciudad.'
  };
  const errors: FieldErrors = {};
  for (const [field, error] of Object.entries(checks)) if (error) errors[field] = error;
  return errors;
}

export function validateLogin(input: {username?: unknown; password?: unknown}): FieldErrors {
  const errors: FieldErrors = {};
  if (!trimmed(input.username)) errors.username = 'Ingresá tu usuario o email.';
  if (typeof input.password !== 'string' || !input.password) errors.password = 'Ingresá tu contraseña.';
  return errors;
}
