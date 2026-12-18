#!/usr/bin/env node
// Offline doc-quality run: this repository plus the local fixtures.
// Sets NODE_ENV before the scanner's logger is imported.

process.env.NODE_ENV = process.env.NODE_ENV || "test";

const { main } = await import("./run-main.js");
const code = await main(process.argv.slice(2));
process.exit(code);
