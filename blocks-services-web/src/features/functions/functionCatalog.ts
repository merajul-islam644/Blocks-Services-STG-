// Catalog of the project's deployed Blocks Logic functions (functionapp
// format). Ids match the .ts file names in the portal workspace; each entry
// carries a one-line description, a sample request body, and how to label the
// interesting fields of its response.
export interface FunctionCatalogEntry {
  id: string;
  description: string;
  sample: Record<string, unknown>;
  fields?: [string, string][];
}

export const functionCatalog: FunctionCatalogEntry[] = [
  {
    id: "price-calculator",
    description: "Computes a quoted total for a list of items — subtotal, tiered discount, VAT and grand total.",
    sample: { items: [{ sku: "SKU-1001", name: "Consulting day", qty: 3, unitPrice: 180 }, { sku: "SKU-2002", name: "Blocks subscription", qty: 1, unitPrice: 490 }], currency: "EUR", vatRate: 0.19 },
    fields: [["subtotal", "Subtotal"], ["discountAmount", "Discount"], ["vatAmount", "VAT"], ["grandTotal", "Grand total"]]
  },
  {
    id: "uuid-generator",
    description: "Generates UUID v4 identifiers on demand (1–100 per call).",
    sample: { count: 3 },
    fields: [["count", "Count"], ["uuids", "UUIDs"]]
  },
  {
    id: "sha256-hash",
    description: "Hashes any text with SHA-256 via Web Crypto.",
    sample: { text: "Blocks Services" },
    fields: [["hash", "SHA-256"]]
  },
  {
    id: "base64-codec",
    description: "Base64 encode/decode utility.",
    sample: { mode: "encode", value: "Blocks Services" },
    fields: [["output", "Output"]]
  },
  {
    id: "password-generator",
    description: "Strong password generator with length + optional symbols.",
    sample: { length: 16, symbols: true },
    fields: [["password", "Password"]]
  },
  {
    id: "lorem-ipsum",
    description: "Lorem ipsum paragraph generator.",
    sample: { paragraphs: 2 },
    fields: []
  },
  {
    id: "emi-calculator",
    description: "Loan EMI with total payable and total interest.",
    sample: { principal: 500000, annualRate: 8.5, months: 60 },
    fields: [["emi", "EMI"], ["totalPayable", "Total payable"], ["totalInterest", "Interest"]]
  },
  {
    id: "bmi-calculator",
    description: "BMI with WHO category.",
    sample: { weightKg: 70, heightCm: 170 },
    fields: [["bmi", "BMI"], ["category", "Category"]]
  },
  {
    id: "unit-converter",
    description: "Converts length (m,km,cm,mm,mile,yard,foot,inch), weight (kg,g,ton,lb,oz) and temperature (c,f,k).",
    sample: { kind: "length", value: 5, from: "km", to: "mile" },
    fields: [["output", "Converted"]]
  },
  {
    id: "slug-generator",
    description: "URL slug from any title text.",
    sample: { text: "Blocks Services — Realtime Demo!" },
    fields: [["slug", "Slug"]]
  },
  {
    id: "otp-generator",
    description: "Numeric one-time password (dev/demo only).",
    sample: { digits: 6 },
    fields: [["otp", "OTP"], ["expiresInSeconds", "Expires in (s)"]]
  },
  {
    id: "text-stats",
    description: "Word/character/sentence counts and reading time.",
    sample: { text: "SELISE Blocks turns ideas into running applications." },
    fields: [["words", "Words"], ["characters", "Characters"], ["sentences", "Sentences"], ["readingMinutes", "Read (min)"]]
  },
  {
    id: "csv-transformer",
    description: "RFC 4180 CSV parse + transform: delimiter sniffing, type inference, filter/sort/group-by.",
    sample: { csv: "product,qty\nKeyboard,2\n\"Monitor 27\",1", mode: "parse" },
    fields: [["rowCount", "Rows"], ["columnCount", "Columns"], ["delimiter", "Delimiter"], ["warnings", "Warnings"]]
  },
  {
    id: "cron-describe",
    description: "Parses a cron expression, describes it in words and computes the next fire times (UTC).",
    sample: { expression: "*/15 9-17 * * MON-FRI", count: 3 },
    fields: [["valid", "Valid"], ["description", "Description"], ["nextRuns", "Next runs"]]
  },
  {
    id: "jwt-inspector",
    description: "Decodes a JWT, checks exp/nbf/iat with clock skew, flags risky tokens, optionally verifies HS256.",
    sample: { token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0IiwibmFtZSI6Ik1lcmFqIiwiZXhwIjo5OTk5OTk5OTk5fQ.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXkk" },
    fields: [["algorithm", "Algorithm"], ["timeStatus", "Time status"], ["valid", "Valid"]]
  },
  {
    id: "iban-validator",
    description: "Validates IBANs: ~90-country registry, ISO 7064 mod-97 checksum, BBAN part extraction.",
    sample: { iban: "DE89 3704 0044 0532 0130 00" },
    fields: [["valid", "Valid"], ["formatted", "IBAN"], ["countryCode", "Country"], ["checkDigits", "Check digits"]]
  },
  {
    id: "card-validator",
    description: "Luhn + brand detection (Visa/MC/Amex/Discover/...), expiry end-of-month and CVC checks, PCI masking.",
    sample: { number: "4242 4242 4242 4242", expiryMonth: 12, expiryYear: 2028, cvc: "123" },
    fields: [["valid", "Valid"], ["brand", "Brand"], ["formatted", "Number"], ["masked", "Masked"]]
  },
  {
    id: "text-diff",
    description: "Line diff with LCS: unified hunks, add/remove stats and similarity ratio.",
    sample: { before: "hello\nworld\nfoo", after: "hello\nWORLD\nfoo\nbar" },
    fields: [["changed", "Changed"], ["stats", "Stats"]]
  },
  {
    id: "markdown-renderer",
    description: "Renders markdown to sanitized HTML — headings, lists, tables, code fences — with a heading outline.",
    sample: { markdown: "# Blocks Services\n\nSome **bold** text with `code`." },
    fields: [["blockCount", "Blocks"], ["headingCount", "Headings"], ["sanitize", "Sanitized"]]
  },
  {
    id: "matrix-linalg",
    description: "Matrix math: add/multiply/transpose/determinant/inverse/rank/solve with strict shape validation.",
    sample: { operation: "inverse", a: [[4, 7], [2, 6]] },
    fields: [["operation", "Operation"], ["dims", "Dimensions"], ["singular", "Singular"]]
  },
  {
    id: "graph-pathfinder",
    description: "Graph algorithms: Dijkstra/BFS shortest paths, topological sort, cycle detection, components.",
    sample: { operation: "dijkstra", nodes: ["A", "B", "C"], edges: [{ from: "A", to: "B", weight: 1 }, { from: "B", to: "C", weight: 2 }, { from: "A", to: "C", weight: 5 }], from: "A", to: "C" },
    fields: [["reachable", "Reachable"], ["distance", "Distance"], ["path", "Path"], ["algorithm", "Algorithm"]]
  },
  {
    id: "geo-toolkit",
    description: "Geo math: haversine distance, destination/bearing, radius bbox, point-in-polygon, geohash.",
    sample: { operation: "distance", from: { lat: 52.52, lon: 13.405 }, to: { lat: 48.8566, lon: 2.3522 }, units: "km" },
    fields: [["distance", "Distance"], ["units", "Units"], ["coincident", "Coincident"]]
  },
  {
    id: "word-service",
    description: "English dictionary service over an embedded 370k-word corpus: spellcheck with suggestions, anagrams, crossword patterns, stats.",
    sample: { operation: "anagrams", word: "listen" },
    fields: [["word", "Word"], ["count", "Count"], ["anagrams", "Anagrams"], ["valid", "Valid"]]
  },
  {
    id: "world-cities",
    description: "World city lookup over embedded GeoNames data (26k cities, admin tables, country facts): search, nearest, bbox, rankings.",
    sample: { operation: "search", query: "dhaka", limit: 3 },
    fields: [["count", "Count"], ["query", "Query"], ["operation", "Operation"]]
  }
];
