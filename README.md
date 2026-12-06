<div align="center">

# SURAKSHA
### Care Beyond Crisis

**A healthcare-first disaster response and emergency coordination platform.**

Connecting medical resources, urgent care priorities, rescue coordination and family safety — in one unified ecosystem.

<br/>

[![React](https://img.shields.io/badge/Frontend-React-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Backend-Node.js-43853D?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Supabase](https://img.shields.io/badge/Database-Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Maps](https://img.shields.io/badge/Maps-Google%20Maps-4285F4?style=flat-square&logo=googlemaps&logoColor=white)](https://mapsplatform.google.com/)

<br/>

**BECAUSE EVERY SECOND MATTERS. EVERY LIFE COUNTS.**

</div>

---

## The idea

During a disaster, the challenge is not just knowing *where* an emergency is happening. It is knowing **who needs medical attention, which healthcare resources may be relevant, what is disrupting access, and how families and responders can stay coordinated.**

SURAKSHA is designed around that healthcare-first perspective. It brings essential emergency information and response workflows into one platform, helping users move from scattered information towards more organised decision-making.

> **Our approach:** Disaster response should not stop at monitoring an incident. It should help connect people, medical needs, resources and response teams.

## Explore the platform

SURAKSHA is organised into four core modules, supported by an offline-resilience layer.

<table>
<tr>
<td width="50%" valign="top">

### 01 / CAREGRAPH
**Healthcare Resource Intelligence**

A healthcare-focused view of hospitals, emergency facilities and essential medical resources. It helps users identify relevant facilities and understand reported access disruptions, including roadblocks.

</td>
<td width="50%" valign="top">

### 02 / CARECLOCK
**Medical Prioritisation**

Designed for time-sensitive medical needs. It helps organise critical cases and highlight response priorities so urgent requirements are easier to recognise and coordinate.

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 03 / RESCUETRACK
**Rescue & Route Coordination**

Map-based situational awareness for emergency locations and response activities. It supports route planning and displays reported roadblocks that may affect movement.

</td>
<td width="50%" valign="top">

### 04 / FAMILYLINK
**Family Safety & Connectivity**

Aims to support family coordination and information sharing during emergencies, with privacy-conscious handling of sensitive information.

</td>
</tr>
</table>

### The supporting layer — SURAKSHA-MESH

**Offline-support and communication resilience**

A supporting layer intended to help the platform remain useful when connectivity is weak or unreliable. It is designed as an extension to the four core modules, not as a separate response module.

---

## How the pieces work together

```mermaid
flowchart TD
    A["Emergency / Disaster Situation"] --> B["SURAKSHA Platform"]
    B --> C["CAREGRAPH<br/>Healthcare resources"]
    B --> D["CARECLOCK<br/>Medical priorities"]
    B --> E["RESCUETRACK<br/>Rescue & route coordination"]
    B --> F["FAMILYLINK<br/>Family coordination"]
    G["SURAKSHA-MESH<br/>Offline-support layer"] -. "Resilience support" .-> B
    C --> H["More informed coordination"]
    D --> H
    E --> H
    F --> H
```

The modules address different parts of the emergency-response journey while contributing to one connected workflow. The goal is to make relevant information easier to access and act upon — not to replace trained emergency personnel or official response systems.

## What makes SURAKSHA different?

- **Healthcare-first by design:** Medical needs and access to healthcare resources are central to the experience.
- **Connected response workflows:** Healthcare intelligence, medical prioritisation, rescue coordination and family connectivity are brought together.
- **Location-aware context:** Maps and reported roadblocks help users understand potential access and movement constraints.
- **Resilience as a design consideration:** SURAKSHA-MESH recognises that connectivity can become unreliable during emergencies.
- **A practical coordination focus:** The platform is designed to support clearer information flow and better-informed decisions.

## Technology behind the platform

| Layer | Technologies |
|---|---|
| Frontend | React.js, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express.js |
| Data storage | SQLite, Supabase (PostgreSQL) |
| Maps & location | Google Maps Platform |
| Weather integration | Open-Meteo API |
| Communication | REST APIs |
| Development | Git, GitHub |

## Application structure

```text
SURAKSHA
│
├── Frontend
│   ├── Dashboard and navigation
│   ├── CareGraph
│   ├── CareClock
│   ├── RescueTrack
│   └── FamilyLink
│
├── Backend
│   ├── Express server
│   └── REST API endpoints
│
├── Data layer
│   ├── SQLite
│   └── Supabase / PostgreSQL
│
└── Integrations
    ├── Google Maps Platform
    └── Open-Meteo API
```

*This is a conceptual overview of the application layers; exact folders and filenames may differ in the repository.*

## Getting started

### Prerequisites

- Node.js and npm
- Git
- Access to the external services configured by your project (where applicable)

### Run locally

```bash
# 1. Clone the repository
git clone https://github.com/divyansh805/Suraksha-final-project.git

# 2. Move into the project directory
cd Suraksha-final-project

# 3. Install dependencies
npm install

# 4. Configure the environment
# Add the API keys and service settings required by your local setup.
# Use the project's existing environment-variable names.
# Never commit real credentials or secret keys.

# 5. Start the development server
npm run dev
```

If the repository uses separate frontend and backend packages, install dependencies and start each service from its respective directory using the scripts defined in that package's `package.json`.

## Configuration & security

SURAKSHA may rely on external services and environment-specific configuration. Before running it locally, configure the required keys and connection details using the variable names expected by the codebase.

- Keep API keys and database credentials out of source control.
- Never expose a Supabase `service_role` key in browser-side code.
- Apply appropriate database access policies and validate permissions on protected operations.
- Treat personal and emergency-related information as sensitive.
- Do not interpret missing or unavailable information as confirmation that a resource or route is safe or available.

## Important information about emergency data

SURAKSHA is a coordination and decision-support prototype. Information shown by the platform should be interpreted according to its source and verification status.

- Live, verified information should be distinguished from staff-reported, reference, demo or simulated records.
- Unverified information should not be presented as confirmed fact.
- An unknown status should remain unknown — it should not be silently treated as safe, available or clear.
- Route suggestions and facility information should be independently verified before operational use.
- The platform does not replace emergency services, official disaster-management authorities, medical professionals or trained dispatch teams.

**In a real emergency, contact the appropriate local emergency services and follow official instructions.**

## Project vision

We envision a response ecosystem where medical needs are not lost in the noise of a crisis, where responders can understand the situation with better context, and where families have a way to stay connected.

SURAKSHA brings that vision into a single, healthcare-first platform — built around the belief that technology should make emergency coordination more human, informed and resilient.

---

<div align="center">

### SURAKSHA — Care Beyond Crisis

**Connecting care. Coordinating response. Supporting lives.**

Made with purpose.

</div>
