# Secrets Generator

A Node.js script to generate various types of cryptographic secrets and keys, similar to OpenSSL functionality.

## Usage

Run the script to generate all types of secrets:

```bash
node scripts/generate-secrets.js
```

Generate a specific type of secret:

```bash
node scripts/generate-secrets.js base64          # Base64 encoded secret (32 bytes)
node scripts/generate-secrets.js hex             # Hex encoded secret (32 bytes)
node scripts/generate-secrets.js alphanumeric    # Alphanumeric string (32 chars)
node scripts/generate-secrets.js uuid            # UUID v4
node scripts/generate-secrets.js password        # Password with special chars (32 chars)
node scripts/generate-secrets.js jwt             # JWT secret (HS256 compatible)
node scripts/generate-secrets.js encryption      # AES-256 encryption key
node scripts/generate-secrets.js apikey          # API key with prefix
```

## Secret Types

| Type | Description | Use Case |
|------|-------------|----------|
| **Base64** | 32 random bytes, base64 encoded | General purpose secrets |
| **Hex** | 32 random bytes, hex encoded | Encryption keys, API keys |
| **Alphanumeric** | 32 character alphanumeric string | Session tokens, IDs |
| **UUID** | RFC 4122 UUID v4 | Unique identifiers |
| **Password** | 32 chars with special characters | Strong passwords |
| **JWT** | 64 bytes, base64 encoded | JWT signing secrets |
| **Encryption** | 32 bytes, hex encoded | AES-256 encryption keys |
| **API Key** | 24 random bytes with prefix | API authentication |

## Security Notes

- All secrets are generated using Node.js's built-in `crypto.randomBytes()` which uses cryptographically strong random number generation
- Secrets are printed to stdout, so be careful where you run this script
- Never commit secrets to version control
- Store secrets securely in environment variables or a secrets manager
- Use different secrets for different purposes

## Examples

### Generate a JWT secret for NextAuth.js

```bash
node scripts/generate-secrets.js jwt
```

Output:
```
JWT Secret (HS256):
8osKQ0Iwc3IEtbFIextYUZGANWR4N51UrS6fnmNL7hRxueWP1TdGkotjQ8QOMFf+VgPWSWbBoVJ7QC6WQ/sRYw==
```

Add to `.env.local`:
```
NEXTAUTH_SECRET=8osKQ0Iwc3IEtbFIextYUZGANWR4N51UrS6fnmNL7hRxueWP1TdGkotjQ8QOMFf+VgPWSWbBoVJ7QC6WQ/sRYw==
```

### Generate an encryption key

```bash
node scripts/generate-secrets.js encryption
```

Output:
```
Encryption Key (AES-256):
c2020d819dfff0da12bcd2fd04fba725c3adaef4b3c7f511cb86abaf3aa36c66
```

Add to `.env.local`:
```
ENCRYPTION_KEY=c2020d819dfff0da12bcd2fd04fba725c3adaef4b3c7f511cb86abaf3aa36c66
```

### Generate an API key

```bash
node scripts/generate-secrets.js apikey
```

Output:
```
API Key:
sk_kLEaAik239xDgosFTSgypr0D3UtYHtG
```

## OpenSSL Alternatives

If you have OpenSSL installed, you can achieve similar results with:

```bash
# Base64 secret (32 bytes)
openssl rand -base64 32

# Hex secret (32 bytes)
openssl rand -hex 32

# UUID
openssl rand -hex 16 | sed 's/\(........\)\(....\)\(....\)\(....\)\(............\)/\1-\2-\3-\4-\5/'
```
