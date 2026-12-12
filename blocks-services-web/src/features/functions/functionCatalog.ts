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
    fields: [["count", "Count"]]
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
  }
];
