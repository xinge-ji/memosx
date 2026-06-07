import { parseArgv } from "./args.js";
import { loadConfig } from "./config.js";
import { execute } from "./commands.js";
import { formatOutput } from "./format.js";
import { helpText } from "./help.js";
import { CliError } from "./errors.js";
export async function main(argv) {
    const parsed = parseArgv(argv);
    if (!parsed.command || parsed.options.help === true || parsed.command === "help") {
        process.stdout.write(helpText());
        return;
    }
    if (parsed.options.version === true || parsed.command === "version") {
        process.stdout.write("memosx 0.1.0\n");
        return;
    }
    const config = loadConfig(parsed);
    const output = await execute(parsed, config);
    process.stdout.write(formatOutput(output.command, output.result, output.format, output.detail));
}
export async function runCli(argv) {
    try {
        await main(argv);
        return 0;
    }
    catch (error) {
        const exitCode = error instanceof CliError ? error.exitCode : 1;
        const message = error instanceof Error ? error.message : String(error);
        process.stderr.write(`${message}\n`);
        return exitCode;
    }
}
