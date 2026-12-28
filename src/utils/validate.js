/**
 * Configuration Validation & Security
 * 
 * Validates .repolens.yml configuration against schema and security best practices.
 * Prevents injection attacks, validates types, and enforces constraints.
 */

import path from "node:path";
import { detectSecrets } from "./secrets.js";

/**
 * Validate configuration object against schema
 * @param {object} config - Configuration to validate
 * @returns {{valid: boolean, errors: Array<string>, warnings: Array<string>}}
 */
export function validateConfig(config) {
  const errors = [];
  const warnings = [];
  
  // Required: configVersion
  if (!config.configVersion) {
    errors.push("Missing required field: configVersion");
  } else if (config.configVersion !== 1) {
    errors.push(`Unsupported configVersion: ${config.configVersion}. Expected: 1`);
  }
  
  // Validate scan configuration
  if (config.scan) {
    const scanErrors = validateScanConfig(config.scan);
    errors.push(...scanErrors);
  } else {
    warnings.push("No scan configuration found. Using defaults.");
  }
  
  // Validate publishers
  if (!config.publishers || Object.keys(config.publishers).length === 0) {
    warnings.push("No publishers configured. Documentation will not be published.");
  } else {
    const publisherErrors = validatePublishers(config.publishers);
    errors.push(...publisherErrors);
  }
  
  // Validate notion configuration
  if (config.notion) {
    const notionErrors = validateNotionConfig(config.notion);
    errors.push(...notionErrors);
    
    const notionWarnings = checkNotionWarnings(config.notion);
    warnings.push(...notionWarnings);
  }
  
  // Validate Obsidian configuration (local vault path; no credentials)
  if (config.obsidian) {
    const obsidianErrors = validateObsidianConfig(config.obsidian);
    errors.push(...obsidianErrors);
  }

  // Validate domains (if present)
  if (config.domains) {
    const domainErrors = validateDomains(config.domains);
    errors.push(...domainErrors);
  }
  
  // Check for secrets in config
  const secretFindings = scanConfigForSecrets(config);
  if (secretFindings.length > 0) {
    for (const finding of secretFindings) {
      errors.push(`SECRET DETECTED in config: ${finding.type} at ${finding.path}`);
    }
  }
  
  // Validate against injection attacks
  const injectionIssues = checkForInjection(config);
  errors.push(...injectionIssues);
  
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validate scan configuration
 */
function validateScanConfig(scan) {
  const errors = [];
  
  if (scan.include) {
    if (!Array.isArray(scan.include)) {
      errors.push("scan.include must be an array of glob patterns");
    } else {
      // Validate each pattern
      for (const pattern of scan.include) {
        if (typeof pattern !== "string") {
          errors.push(`Invalid pattern in scan.include: ${pattern} (must be string)`);
          continue; // Skip further checks if not a string
        }
        
        // Check for dangerous patterns
        if (pattern.includes("..")) {
          errors.push(`Dangerous pattern in scan.include: ${pattern} (contains "..")`);
        }
        if (pattern.includes("\0")) {
          errors.push(`Dangerous pattern in scan.include: null byte`);
        }
        if (path.isAbsolute(pattern) || /^[A-Za-z]:[\\/]/.test(pattern)) {
          errors.push(`Absolute pattern in scan.include: ${pattern}`);
        }
        
        // Warn about overly broad patterns
        if (pattern === "**" || pattern === "**/*") {
          errors.push(`Overly broad pattern: ${pattern}. This may cause performance issues.`);
        }
      }
    }
  }
  
  if (scan.ignore) {
    if (!Array.isArray(scan.ignore)) {
      errors.push("scan.ignore must be an array of glob patterns");
    } else {
      for (const pattern of scan.ignore) {
        if (typeof pattern !== "string") {
          errors.push(`Invalid pattern in scan.ignore: ${pattern} (must be string)`);
          continue; // Skip further checks if not a string
        }
      }
    }
  }
  
  // Validate root if present
  if (scan.root && typeof scan.root !== "string") {
    errors.push("scan.root must be a string");
  }
  
  return errors;
}

/**
 * Validate publishers configuration
 */
function validatePublishers(publishers) {
  const errors = [];
  
  if (!Array.isArray(publishers) && typeof publishers !== "object") {
    errors.push("publishers must be an array or object");
    return errors;
  }
  
  const validPublishers = ["notion", "markdown", "confluence", "github_wiki", "obsidian"];
  
  if (Array.isArray(publishers)) {
    for (const pub of publishers) {
      if (!validPublishers.includes(pub)) {
        errors.push(`Unknown publisher: ${pub}. Valid: ${validPublishers.join(", ")}`);
      }
    }
  } else {
    for (const [key, value] of Object.entries(publishers)) {
      if (!validPublishers.includes(key)) {
        errors.push(`Unknown publisher: ${key}. Valid: ${validPublishers.join(", ")}`);
      }
      
      // Validate publisher config
      if (typeof value !== "object" && typeof value !== "boolean") {
        errors.push(`Invalid config for publisher ${key}`);
      }
    }
  }
  
  return errors;
}

/**
 * Validate Notion configuration
 */
function validateNotionConfig(notion) {
  const errors = [];
  
  if (notion.workspaceId && typeof notion.workspaceId !== "string") {
    errors.push("notion.workspaceId must be a string");
  }
  
  if (notion.branches) {
    if (!Array.isArray(notion.branches)) {
      errors.push("notion.branches must be an array");
    } else {
      for (const branch of notion.branches) {
        if (typeof branch !== "string") {
          errors.push(`Invalid branch name: ${branch} (must be string)`);
        }
        
        // Check for dangerous branch names
        if (branch.includes("..") || branch.includes("/")) {
          errors.push(`Invalid branch name: ${branch} (contains dangerous characters)`);
        }
      }
    }
  }
  
  return errors;
}

/**
 * Validate Obsidian vault configuration.
 * The vault may be absolute (it lives outside the repo). The folder must
 * stay inside that vault.
 */
function validateObsidianConfig(obsidian) {
  const errors = [];

  if (typeof obsidian !== "object" || Array.isArray(obsidian)) {
    errors.push("obsidian must be an object");
    return errors;
  }

  if (obsidian.vault !== undefined) {
    if (typeof obsidian.vault !== "string" || obsidian.vault.trim() === "") {
      errors.push("obsidian.vault must be a non-empty string");
    } else if (obsidian.vault.includes("\0")) {
      errors.push("obsidian.vault contains a null byte");
    }
  }

  if (obsidian.folder !== undefined) {
    if (typeof obsidian.folder !== "string" || obsidian.folder.trim() === "") {
      errors.push("obsidian.folder must be a non-empty string");
    } else if (obsidian.folder.includes("\0")) {
      errors.push("obsidian.folder contains a null byte");
    } else if (
      path.isAbsolute(obsidian.folder) ||
      /^[A-Za-z]:[\\/]/.test(obsidian.folder) ||
      obsidian.folder.split(/[\\/]/).some((part) => part === "..")
    ) {
      errors.push("obsidian.folder must be a relative path inside the vault");
    }
  }

  if (obsidian.branches !== undefined) {
    if (!Array.isArray(obsidian.branches)) {
      errors.push("obsidian.branches must be an array");
    } else {
      for (const branch of obsidian.branches) {
        if (typeof branch !== "string") {
          errors.push(`Invalid branch name: ${branch} (must be string)`);
        }
      }
    }
  }

  for (const flag of ["index", "frontmatter", "wikilinks"]) {
    if (obsidian[flag] !== undefined && typeof obsidian[flag] !== "boolean") {
      errors.push(`obsidian.${flag} must be a boolean`);
    }
  }

  return errors;
}

/**
 * Check for Notion configuration warnings
 */
function checkNotionWarnings(notion) {
  const warnings = [];
  
  if (!notion.branches || notion.branches.length === 0) {
    warnings.push("notion.branches not configured. All branches will publish to Notion (may cause conflicts).");
  }
  
  if (!notion.workspaceId) {
    warnings.push("notion.workspaceId not set. Will use environment variable NOTION_WORKSPACE_ID.");
  }
  
  return warnings;
}

/**
 * Validate domains configuration (object format: { key: { match: [], description? } })
 */
function validateDomains(domains) {
  const errors = [];
  
  if (typeof domains !== "object" || Array.isArray(domains)) {
    errors.push("domains must be an object");
    return errors;
  }
  
  for (const [key, domain] of Object.entries(domains)) {
    if (typeof domain !== "object" || Array.isArray(domain)) {
      errors.push(`domains.${key} must be an object`);
      continue;
    }
    
    if (!domain.match || !Array.isArray(domain.match)) {
      errors.push(`domains.${key} must have a 'match' array`);
    } else {
      for (const pattern of domain.match) {
        if (typeof pattern !== "string") {
          errors.push(`Invalid pattern in domains.${key}.match: ${pattern}`);
        }
      }
    }
    
    if (domain.description && typeof domain.description !== "string") {
      errors.push(`domains.${key}.description must be a string`);
    }
  }
  
  return errors;
}

/**
 * Scan configuration for accidentally included secrets
 */
function scanConfigForSecrets(config, path = "root", depth = 0) {
  const findings = [];
  
  // Prevent infinite recursion
  if (depth > 20) {
    return findings;
  }
  
  if (typeof config === "string") {
    const secrets = detectSecrets(config);
    for (const secret of secrets) {
      findings.push({
        ...secret,
        path,
      });
    }
  } else if (Array.isArray(config)) {
    config.forEach((item, index) => {
      findings.push(...scanConfigForSecrets(item, `${path}[${index}]`, depth + 1));
    });
  } else if (typeof config === "object" && config !== null) {
    // Detect circular references by checking if we've seen this object before
    try {
      for (const [key, value] of Object.entries(config)) {
        findings.push(...scanConfigForSecrets(value, `${path}.${key}`, depth + 1));
      }
    } catch (e) {
      // Handle circular references or maximum call stack
      return findings;
    }
  }
  
  return findings;
}

/**
 * Check for potential injection attacks in config
 */
function checkForInjection(config) {
  const errors = [];
  
  // Check for shell injection in patterns
  const dangerousChars = [";", "|", "&", "`", "$", "(", ")", "<", ">"];
  
  function checkString(str, context) {
    if (typeof str !== "string" || !str) return;
    
    for (const char of dangerousChars) {
      if (str.includes(char)) {
        errors.push(`Potentially dangerous character '${char}' found in ${context}: "${str}"`);
      }
    }
    
    // Check for command substitution
    if (str.includes("$(") || str.includes("${")) {
      errors.push(`Command substitution detected in ${context}: "${str}"`);
    }
  }
  
  // Check scan patterns
  if (config.scan?.include && Array.isArray(config.scan.include)) {
    config.scan.include.forEach((pattern, i) => {
      if (typeof pattern === "string") {
        checkString(pattern, `scan.include[${i}]`);
      }
    });
  }
  
  if (config.scan?.exclude && Array.isArray(config.scan.exclude)) {
    config.scan.exclude.forEach((pattern, i) => {
      if (typeof pattern === "string") {
        checkString(pattern, `scan.exclude[${i}]`);
      }
    });
  }
  
  if (config.scan?.ignore && Array.isArray(config.scan.ignore)) {
    config.scan.ignore.forEach((pattern, i) => {
      if (typeof pattern === "string") {
        checkString(pattern, `scan.ignore[${i}]`);
      }
    });
  }
  
  if (config.cross_repo?.repositories && Array.isArray(config.cross_repo.repositories)) {
    config.cross_repo.repositories.forEach((entry, i) => {
      if (typeof entry === "string") {
        checkString(entry, `cross_repo.repositories[${i}]`);
      }
    });
  }

  if (config.boundaries && typeof config.boundaries === "object" && !Array.isArray(config.boundaries)) {
    const checkList = (list, label) => {
      if (!Array.isArray(list)) return;
      list.forEach((entry, i) => {
        if (typeof entry === "string") checkString(entry, `${label}[${i}]`);
      });
    };
    (config.boundaries.layers || []).forEach((layer, i) => {
      if (!layer || typeof layer !== "object") return;
      if (typeof layer.name === "string") checkString(layer.name, `boundaries.layers[${i}].name`);
      checkList(layer.paths, `boundaries.layers[${i}].paths`);
      checkList(layer.may_import, `boundaries.layers[${i}].may_import`);
      checkList(layer.may_not_import, `boundaries.layers[${i}].may_not_import`);
    });
    (config.boundaries.sensitive || []).forEach((entry, i) => {
      if (!entry || typeof entry !== "object") return;
      if (typeof entry.name === "string") checkString(entry.name, `boundaries.sensitive[${i}].name`);
      checkList(entry.paths, `boundaries.sensitive[${i}].paths`);
      checkList(entry.allowed_importers, `boundaries.sensitive[${i}].allowed_importers`);
    });
  }

  // Check domain patterns (object format: { key: { match: [] } })
  if (config.domains && typeof config.domains === "object" && !Array.isArray(config.domains)) {
    for (const [domainKey, domain] of Object.entries(config.domains)) {
      if (domain.match && Array.isArray(domain.match)) {
        domain.match.forEach((pattern, j) => {
          if (typeof pattern === "string") {
            checkString(pattern, `domains.${domainKey}.match[${j}]`);
          }
        });
      }
    }
  }
  
  return errors;
}

/**
 * Sanitize configuration for safe logging
 * Removes or redacts sensitive fields
 */
export function sanitizeConfigForLogging(config) {
  const sanitized = JSON.parse(JSON.stringify(config));
  
  // Redact sensitive fields
  if (sanitized.notion?.workspaceId) {
    const id = sanitized.notion.workspaceId;
    sanitized.notion.workspaceId = id.substring(0, 4) + "***" + id.substring(id.length - 4);
  }
  
  // Remove any tokens
  delete sanitized.notion?.token;
  delete sanitized.ai?.apiKey;
  
  return sanitized;
}

/**
 * Validate file path is safe (no directory traversal)
 */
export function validateSafePath(filePath) {
  if (typeof filePath !== "string") {
    return { valid: false, error: "File path must be a string" };
  }
  
  // Check for directory traversal
  if (filePath.includes("..")) {
    return { valid: false, error: "Directory traversal not allowed" };
  }
  
  // Check for absolute paths (should use relative)
  if (filePath.startsWith("/") || /^[a-zA-Z]:/.test(filePath)) {
    return { valid: false, error: "Absolute paths not allowed in configuration" };
  }
  
  // Check for null bytes
  if (filePath.includes("\0")) {
    return { valid: false, error: "Null bytes not allowed in file paths" };
  }
  
  return { valid: true };
}
