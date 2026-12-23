import {UniqueConstraintError} from 'sequelize';
import {isDate} from './dates';
import {FieldErrors, InvalidFieldsError} from './errors';

// Validación de los datos que llegan a la API. Cada recurso declara una regla por campo, y
// acá se juntan los errores de todos para responderlos de una vez, con un mensaje por campo.

type Result<V> = {value: V} | {error: string};
export type Rule<V> = (value: unknown) => Result<V>;
export type Rules<T> = {[K in keyof T]-?: Rule<T[K]>};

// Límites de las columnas: VARCHAR(255), INTEGER y DECIMAL(10,2).
const TEXT_MAX = 255;
const INTEGER_MAX = 2147483647;
const AMOUNT_MAX = 99999999.99;

const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '') || Number.isNaN(value);

// Los formularios pueden mandar los números como texto.
const toNumber = (value: unknown): number =>
  typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// `label` es el nombre del campo con su artículo, p. ej. 'la capacidad'.
const required =
  <V>(label: string, check: Rule<V>): Rule<V> =>
  (value) =>
    isBlank(value) ? {error: `Completá ${label}.`} : check(value);

export const text = (label: string, max = TEXT_MAX): Rule<string> =>
  required<string>(label, (value) => {
    if (typeof value !== 'string') return {error: `${capitalize(label)} debe ser un texto.`};
    const trimmed = value.trim();
    return trimmed.length > max ? {error: `${capitalize(label)} no puede superar los ${max} caracteres.`} : {value: trimmed};
  });

export const integer = (label: string, {min = 0, max = INTEGER_MAX} = {}): Rule<number> =>
  required<number>(label, (value) => {
    const number = toNumber(value);
    if (Number.isInteger(number) && number >= min && number <= max) return {value: number};
    const range = max === INTEGER_MAX ? `mayor o igual a ${min}` : `entre ${min} y ${max}`;
    return {error: `${capitalize(label)} debe ser un número entero ${range}.`};
  });

export const amount = (label: string): Rule<number> =>
  required<number>(label, (value) => {
    const number = toNumber(value);
    if (number >= 0 && number <= AMOUNT_MAX) return {value: number};
    return {error: `${capitalize(label)} debe ser un número entre 0 y ${AMOUNT_MAX}.`};
  });

export const date = (label: string): Rule<string> =>
  required<string>(label, (value) =>
    isDate(value) ? {value} : {error: `${capitalize(label)} debe ser una fecha válida, con formato AAAA-MM-DD.`}
  );

export const oneOf = <V extends string>(label: string, options: Record<string, V>): Rule<V> =>
  required<V>(label, (value) => {
    const valid = Object.values(options);
    const match = valid.find((option) => option === value);
    return match !== undefined ? {value: match} : {error: `${capitalize(label)} debe ser uno de: ${valid.join(', ')}.`};
  });

// Id de otro registro. Sólo mira el formato: que exista se controla con assertExists.
export const reference = (label: string): Rule<number> => (value) => {
  const id = toNumber(value);
  return Number.isInteger(id) && id > 0 && id <= INTEGER_MAX ? {value: id} : {error: `Elegí ${label}.`};
};

export const listOfTexts =
  (label: string): Rule<string[]> =>
  (value) =>
    Array.isArray(value) && value.every((item) => typeof item === 'string' && item.trim() !== '')
      ? {value: value.map((item: string) => item.trim())}
      : {error: `${capitalize(label)} debe ser una lista de textos.`};

// Adapta una regla que devuelve sólo el mensaje de error, como las de account-rules.
export const checked =
  <V>(findError: (value: unknown) => string | undefined, read: (value: unknown) => V): Rule<V> =>
  (value) => {
    const error = findError(value);
    return error ? {error} : {value: read(value)};
  };

// Un campo que puede faltar o venir vacío: en ese caso vale `fallback`.
export const optional =
  <V, F>(rule: Rule<V>, fallback: F): Rule<V | F> =>
  (value) =>
    isBlank(value) ? {value: fallback} : rule(value);

const invalidFields = (fields: FieldErrors, status: 400 | 409 = 400): InvalidFieldsError =>
  new InvalidFieldsError(status === 409 ? 'Ya existe un registro con esos datos' : 'Datos inválidos', fields, status, Object.values(fields).join(' '));

const run = <T extends object>(input: unknown, rules: Rules<T>, fields: (keyof T)[]): Partial<T> => {
  const source = input as Partial<Record<keyof T, unknown>>;
  const data: Partial<T> = {};
  const errors: FieldErrors = {};
  for (const field of fields) {
    const result = rules[field](source[field]);
    if ('error' in result) errors[String(field)] = result.error;
    else data[field] = result.value;
  }
  if (Object.keys(errors).length > 0) throw invalidFields(errors);
  return data;
};

const fieldsOf = <T extends object>(rules: Rules<T>): (keyof T)[] => Object.keys(rules) as (keyof T)[];

// Alta: aplica todas las reglas. Los campos que no tienen regla se ignoran.
export const validateNew = <T extends object>(input: unknown, rules: Rules<T>): T => run(input, rules, fieldsOf(rules)) as T;

// Edición: valida sólo los campos enviados, los demás quedan como están. Con `current` tampoco
// valida los que llegan igual a como están guardados: los formularios reenvían todos, y una
// cuenta anterior a las reglas actuales no se podría editar sin corregirla entera.
export const validateChanges = <T extends object>(input: unknown, rules: Rules<T>, current?: Partial<T>): Partial<T> => {
  const source = input as Partial<T>;
  const changed = fieldsOf(rules).filter(
    (field) => source[field] !== undefined && !(current && field in current && source[field] === current[field])
  );
  return run(source, rules, changed);
};

export const assertExists = async (search: Promise<unknown>, field: string, message: string): Promise<void> => {
  if (!(await search)) throw invalidFields({[field]: message});
};

export const alreadyTaken = (fields: FieldErrors): InvalidFieldsError => invalidFields(fields, 409);

// Convierte el error de un índice único de la base en un 409 que nombra el campo repetido.
export const rejectDuplicate = async <T>(write: Promise<T>, field: string, message: string): Promise<T> => {
  try {
    return await write;
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw alreadyTaken({[field]: message});
    throw error;
  }
};
