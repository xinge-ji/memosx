export class CliError extends Error {
  constructor(message: string, public readonly exitCode = 2) {
    super(message);
    this.name = "CliError";
  }
}

export function assertPresent<T>(
  value: T | undefined | null | "",
  message: string,
): T {
  if (value === undefined || value === null || value === "") {
    throw new CliError(message);
  }
  return value;
}
