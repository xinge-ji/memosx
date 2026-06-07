export class CliError extends Error {
    exitCode;
    constructor(message, exitCode = 2) {
        super(message);
        this.exitCode = exitCode;
        this.name = "CliError";
    }
}
export function assertPresent(value, message) {
    if (value === undefined || value === null || value === "") {
        throw new CliError(message);
    }
    return value;
}
