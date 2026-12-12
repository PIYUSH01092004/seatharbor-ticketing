import { Transform } from 'class-transformer';
import { registerDecorator, type ValidationOptions } from 'class-validator';

export function TrimString(): PropertyDecorator {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
}

export function TrimOptionalString(): PropertyDecorator {
  return Transform(({ value }) => {
    if (typeof value !== 'string') {
      return value;
    }
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  });
}

export function StrictBodyNumber(): PropertyDecorator {
  return Transform(({ value }) => {
    if (value === undefined) {
      return undefined;
    }
    if (typeof value === 'number') {
      return value;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        return Number(trimmed);
      }
    }
    return Number.NaN;
  });
}

export function StrictQueryNumber(): PropertyDecorator {
  return Transform(({ value }) => {
    if (value === undefined) {
      return undefined;
    }
    if (typeof value === 'string' && value.trim() === '') {
      return undefined;
    }
    if (typeof value === 'number') {
      return value;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        return Number(trimmed);
      }
    }
    return Number.NaN;
  });
}

export function StrictQueryBoolean(): PropertyDecorator {
  return Transform(({ value }) => {
    if (value === undefined || value === '') {
      return undefined;
    }
    if (value === true || value === 'true') {
      return true;
    }
    if (value === false || value === 'false') {
      return false;
    }
    return value;
  });
}

export function MinTrimmedLength(
  min: number,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'minTrimmedLength',
      target: object.constructor,
      propertyName: String(propertyName),
      constraints: [min],
      options: {
        message: `${String(propertyName)} must contain at least ${min} non-whitespace characters.`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return typeof value === 'string' && value.trim().length >= min;
        },
      },
    });
  };
}
