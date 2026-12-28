const FLAGS_WITH_VALUE = new Set([
  "--config",
  "--target",
  "--format",
  "--out",
  "--base",
  "--head",
  "--url",
  "--link",
  "--label",
  "--port",
  "--host",
  "--webhook-path",
]);
const BOOLEAN_FLAGS = new Set([
  "--quick",
  "--non-interactive",
  "--dry-run",
  "--force",
  "--strict",
  "--fail",
  "--verbose",
  "--manifest",
  "--json",
  "--deterministic",
  "--ai",
  "--help",
  "-h",
  "--version",
  "-v",
]);

/**
 * Parse RepoLens argv (already sliced past node and the script path).
 * Global options may appear before or after the command.
 */
export function parseCliArgs(argv) {
  const flags = {};
  const positionals = [];
  const errors = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("-")) {
      if (FLAGS_WITH_VALUE.has(arg)) {
        const value = argv[i + 1];
        if (value == null || value.startsWith("-")) {
          errors.push(`${arg} requires a value`);
        } else {
          flags[arg] = value;
          i += 1;
        }
      } else if (BOOLEAN_FLAGS.has(arg)) {
        flags[arg] = true;
      } else {
        errors.push(`Unknown option: ${arg}`);
      }
    } else {
      positionals.push(arg);
    }
  }

  const command = positionals[0];
  let question = "";
  let paths = [];
  if (command === "ask") {
    question = positionals.slice(1).join(" ");
  } else if (command === "cross-repo") {
    paths = positionals.slice(1);
  } else if (positionals.length > 1) {
    errors.push(`Unexpected argument: ${positionals.slice(1).join(" ")}`);
  }

  return {
    command,
    flags,
    errors,
    question,
    paths,
    help: Boolean(flags["--help"] || flags["-h"] || command === "help"),
    version: Boolean(flags["--version"] || flags["-v"] || command === "version"),
  };
}
