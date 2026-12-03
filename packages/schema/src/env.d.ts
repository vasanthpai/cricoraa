/**
 * Runtime globals available in every target (browsers, Node 22+, Deno) but not in the ES lib.
 * Declared here so the package does not depend on DOM or Node type definitions.
 */
declare function structuredClone<T>(value: T): T;
