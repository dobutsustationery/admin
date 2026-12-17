# Dobutsu Stationery Admin

[![Unit Tests](https://github.com/dobutsustationery/admin/actions/workflows/unit-tests.yml/badge.svg)](https://github.com/dobutsustationery/admin/actions/workflows/unit-tests.yml)
[![E2E Tests](https://github.com/dobutsustationery/admin/actions/workflows/e2e-tests.yml/badge.svg)](https://github.com/dobutsustationery/admin/actions/workflows/e2e-tests.yml)
[![Live Contracts](https://github.com/dobutsustationery/admin/actions/workflows/live-contracts.yml/badge.svg)](https://github.com/dobutsustationery/admin/actions/workflows/live-contracts.yml)
[![Live E2E](https://github.com/dobutsustationery/admin/actions/workflows/live-e2e.yml/badge.svg)](https://github.com/dobutsustationery/admin/actions/workflows/live-e2e.yml)

Administration portal for managing inventory, sales, and operations for Dobutsu Stationery - an online stationery store specializing in unique items from Japan.

See [Event sourcing architecture](EVENT_SOURCING_ARCHITECTURE.md) for how clients recover state and why automated work has made replay expensive.

## Overview

This is a SvelteKit-based admin application with Firebase backend providing tools for:

- **Inventory Management**: Track and manage stationery products using barcode scanning
- **Order Processing**: Pack and ship orders
- **Sales Processing**: Handle transactions and payments via PayPal
- **Administration**: Manage store operations and settings

## Tech Stack

- **Frontend**: SvelteKit with TypeScript
- **Backend**: Firebase (Firestore, Hosting, Authentication)
- **State Management**: Redux Toolkit integrated with Svelte stores
- **Build Tool**: Vite
- **Linter**: Biome
- **Package Manager**: Bun (with npm fallback)

## Quick Start

### Prerequisites

- Node.js 18+ or Bun 1.0+
- Firebase CLI: `npm install -g firebase-tools`
- Git
- [Nix](https://nixos.org/download.html) and [Direnv](https://direnv.net/)

### Installation

1.  **Clone the repository**

    ```bash
    git clone https://github.com/dobutsustationery/admin.git
    cd admin
    ```

2.  **Activate the Environment**
    This project uses Nix and Direnv to manage dependencies (Node.js, Bun, Java/OpenJDK, etc.) deterministically.

    ```bash
    direnv allow
    ```

    _Note: If you need to add system-level tools (like a specific CLI or language runtime), update `flake.nix` and run `direnv allow` again._

3.  **Install dependencies**
    ```bash
    bun install  # Recommended
    # or
    npm install
    ```

> **Note for npm users**:
>
> - A postinstall script automatically installs the correct Biome CLI package for your platform (Linux, macOS, or Windows)
> - This approach ensures reliable installation while maintaining full linter functionality on all platforms

### Environment Configuration

This application supports three environments:

1. **Local** - Firebase emulators for offline development
2. **Staging** - Staging Firebase project (optional)
3. **Production** - Production Firebase project

#### Quick Setup

**Option 1: Local Development with Emulators (Recommended for development)**

```bash
# No additional setup needed - uses .env.local by default
npm run dev:local

# In a separate terminal, start the Firebase emulators
npm run emulators
```

**Option 2: Production Environment**

```bash
# Uses production Firebase project
npm run dev:production
```

**Option 3: Staging Environment**

```bash
# First, update .env.staging with your staging Firebase credentials
# Then run:
npm run dev:staging
```

#### Environment Switcher (Alternative Method)

If you prefer to use `npm run dev` without specifying the mode each time, you can use the environment switcher scripts to set a default:

```bash
# Switch to local environment
npm run env:local

# Switch to staging environment
npm run env:staging

# Switch to production environment
npm run env:production

# Now just run dev normally - it will use the selected environment
npm run dev
```

This copies the selected environment configuration to `.env`, which becomes your default environment.

**Note:** The actual environment files are:

- Local: `.env.emulator` (used with `--mode emulator`)
- Staging: `.env.staging` (used with `--mode staging`)
- Production: `.env.production` (used with `--mode production`)

The `.env.local` file is also present and loaded by Vite in all non-production modes.

#### Detailed Environment Setup

The application uses Vite's environment mode feature. Pre-configured environment files are provided:

- `.env.emulator` - Local emulator configuration (used with `--mode emulator`)
- `.env.local` - Vite's local override file (always loaded in non-production)
- `.env.staging` - Staging environment configuration (used with `--mode staging`)
- `.env.production` - Production environment configuration (used with `--mode production`)

To customize your environment:

1. Copy `.env.example` to `.env` if you want to override the defaults
2. Set `VITE_FIREBASE_ENV` to `local`, `staging`, or `production`
3. Configure the appropriate Firebase credentials

**Converting Firebase Console Config:**

If you have a Firebase web app configuration from the Firebase Console, use the provided utility to convert it to the `.env` format:

```bash
# Interactive mode - paste your Firebase config
npm run firebase:convert:staging
# or
npm run firebase:convert:production

# Or convert from a file
node scripts/firebase-config-to-env.js --input firebase-config.json --env staging --output .env.staging
```

See `scripts/README.md` for detailed information about the Firebase config converter utility.

See `.env.example` for all available configuration options.

### Running the Application

**Local Development with Emulators:**

```bash
# Terminal 1: Start Firebase emulators
npm run emulators

# Terminal 2: Start dev server
npm run dev:local
# or simply
npm run dev
```

The application will be available at `http://localhost:5173`
The Firebase Emulator UI will be available at `http://localhost:4000`

**Development with Staging/Production:**

```bash
# Staging
npm run dev:staging

# Production
npm run dev:production
```

### Firebase Emulator Commands

```bash
# Start emulators
npm run emulators

# Export emulator data (save state)
npm run emulators:export

# Import previously exported data
npm run emulators:import
```

### Data Transfer Between Environments

Transfer Firestore data between production, staging, and emulator environments:

```bash
# Transfer from production to emulator (for local testing with real data)
npm run data:transfer -- --from production --to emulator

# Export data from production
npm run data:export -- --source production --output ./data-export

# Import data to staging
npm run data:import -- --target staging --input ./data-export
```

**For detailed usage and options, see [DATA_TRANSFER.md](docs/tools/DATA_TRANSFER.md).**

### Building for Production

```bash
# Build the application
npm run build
# or for specific environment
npm run build:local
npm run build:staging
npm run build:production

# Preview the production build
npm run preview
```

**For detailed environment configuration information, see [ENVIRONMENT_SETUP.md](docs/setup/reproducible-environment.md).**

### Deployment

```bash
# Login to Firebase (first time only)
firebase login

# Deploy to Firebase Hosting
firebase deploy --only hosting
```

## Development

### Code Quality

```bash
# Run linter
bun run lint
npm run lint

# Auto-fix linting issues
bun run lint:fix
npm run lint:fix

# Format code
bun run format
npm run format

# Type checking
bun run check
npm run check
```

### Testing

```bash
# Run unit tests
bun test
npm test

# Watch mode
bun run test:watch
npm run test:watch

# With coverage
bun test --coverage
npm test -- --coverage
```

### E2E Testing

End-to-end tests use Playwright with Firebase emulators. See [E2E_TEST_GUIDELINES.md](docs/testing/E2E_TEST_GUIDELINES.md) for comprehensive guidelines.

```bash
# Run E2E tests (manages emulators automatically)
npm run test:e2e

# Run with emulators already running
npm run test:e2e:simple

# Interactive UI mode
npm run test:e2e:ui

# Headed mode (see browser)
npm run test:e2e:headed
```

### Live Integration Testing (Drive/Photos)

For tests involving real Google APIs (Live E2E), specific credentials are required.
See **[LIVE_E2E_SETUP.md](docs/setup/LIVE_E2E_SETUP.md)** for setup instructions.

```bash
# Verify credentials
npm run test:live:doctor

# Run live integration tests
npm run test:live:e2e
```

**Key principles:**

- Tests must come with committed baseline screenshots
- Zero-pixel tolerance is enforced (exact match required)
- No arbitrary delays or retries allowed
- Test authors are responsible for generating baselines

## Project Structure

```
admin/
├── .github/              # GitHub configuration and Copilot instructions
├── src/
│   ├── lib/             # Shared components and utilities
│   │   ├── firebase.ts  # Firebase configuration
│   │   ├── store.ts     # Redux store setup
│   │   ├── inventory.ts # Inventory state management
│   │   ├── names.ts     # Names/values state management
│   │   └── *.svelte     # Reusable Svelte components
│   ├── routes/          # SvelteKit routes (pages)
│   │   ├── +layout.svelte      # Root layout with auth
│   │   ├── +page.svelte        # Home page (inventory entry)
│   │   ├── inventory/          # Inventory list page
│   │   ├── orders/             # Orders list page
│   │   ├── order/              # Order packing page
│   │   ├── csv/                # CSV export page
│   │   ├── names/              # Names management page
│   │   └── payments/           # Payments tracking page
│   ├── app.html         # HTML template
│   └── app.d.ts         # TypeScript definitions
├── static/              # Static assets
├── tests/               # Unit tests
├── firebase.json        # Firebase configuration
├── package.json         # Dependencies and scripts
└── vite.config.ts       # Vite configuration
```

## Features

### Barcode Scanning

- Scan JAN codes using device camera
- Supports QR codes and Data Matrix formats
- Auto-lookup in inventory database
- Audio feedback on successful scan

### Multi-User Synchronization

- Real-time updates across all connected admins
- Firebase-based action broadcasting
- Conflict resolution for concurrent edits
- Activity tracking and presence indicators

### Image Management

- Camera snapshot capability
- Google Custom Search integration
- Automatic description generation
- Manual image selection

## Documentation

- **[ENVIRONMENT_SETUP.md](docs/setup/reproducible-environment.md)**: Comprehensive guide for environment configuration
- **[E2E_TEST_GUIDELINES.md](docs/testing/E2E_TEST_GUIDELINES.md)**: Guidelines for writing E2E tests with Playwright
- **[scripts/README.md](scripts/README.md)**: Firebase config to .env converter utility documentation
- **[DATA_TRANSFER.md](docs/tools/DATA_TRANSFER.md)**: Guide for transferring data between environments
- **[DESIGN_OVERVIEW.md](docs/design/DESIGN_OVERVIEW.md)**: Architecture, data models, and technical details
- **[SHOPIFY_INTEGRATION.md](docs/integrations/SHOPIFY_INTEGRATION.md)**: Design document for Shopify integration and two-way sync
- **[PRODUCT_IMPORT_DESIGN.md](docs/design/PRODUCT_IMPORT_DESIGN.md)**: Design for photo-based product import process with LLM assistance
- **[GOOGLE_DRIVE_AND_SHEETS_INTEGRATION.md](docs/integrations/GOOGLE_DRIVE_AND_SHEETS_INTEGRATION.md)**: Design for integrating Google Drive and Google Sheets for file exports, logging, and collaborative data management
- **[PHOTOS_INTEGRATION.md](docs/integrations/PHOTOS_INTEGRATION.md)**: Google Photos API integration specification for product import workflow
- **[.github/copilot-instructions.md](.github/copilot-instructions.md)**: Guidelines for working with GitHub Copilot

## Contributing

1. Follow the code style guidelines in `.github/copilot-instructions.md`
2. Use TypeScript with proper typing
3. Write tests for new features
4. Run linter before committing: `bun run lint:fix`
5. Ensure all tests pass: `bun test`

## License

Proprietary - All rights reserved. See [LICENSE](LICENSE) file for details.

## Support

For issues or questions:

- Check the [DESIGN_OVERVIEW.md](docs/design/DESIGN_OVERVIEW.md) for architecture details
- Review existing code for patterns
- Open an issue on GitHub
