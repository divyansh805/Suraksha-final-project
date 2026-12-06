<div align="center">

# SURAKSHA
### Care Beyond Crisis

**When Every Second Matters, Every Connection Counts.**

A healthcare-first disaster response platform connecting citizens, hospitals and response teams across India.

[![React](https://img.shields.io/badge/React-UI-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Language-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Backend-43853D?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Database-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)

</div>

---

## A closer look

### The SURAKSHA experience
![SURAKSHA homepage](assets/suraksha-homepage.webp)

### Four integrated modules
![SURAKSHA modules](assets/suraksha-modules.webp)

---

## Why SURAKSHA?

During a disaster, the challenge is bigger than identifying an incident. People need access to relevant healthcare resources, medical needs must be prioritised, responders need situational context, and families need ways to stay connected.

**SURAKSHA brings these needs into one healthcare-first coordination platform.**

## Four modules. One connected response.

| Module | What it does |
|---|---|
| **CareGraph** | Maps healthcare facilities and essential resources, while highlighting reported access disruptions such as roadblocks. |
| **CareClock** | Helps organise time-sensitive medical needs and clinician-defined treatment priorities. |
| **RescueTrack** | Supports map-based rescue coordination, citizen help requests, route planning and roadblock awareness. |
| **FamilyLink** | Supports privacy-conscious family check-ins and missing-person enquiries, with human review before sensitive information is disclosed. |

**SURAKSHA-MESH** is the supporting offline-resilience layer, designed to help address unreliable connectivity. It complements the four core modules.

## How it fits together

```mermaid
flowchart TD
    A["Emergency situation"] --> B["SURAKSHA"]
    B --> C["CareGraph · Healthcare resources"]
    B --> D["CareClock · Medical priorities"]
    B --> E["RescueTrack · Rescue coordination"]
    B --> F["FamilyLink · Family safety"]
    G["SURAKSHA-MESH · Offline support"] -.-> B
    C --> H["More informed coordination"]
    D --> H
    E --> H
    F --> H
```

## Technology

| Area | Stack |
|---|---|
| Frontend | React.js, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | SQLite, Supabase (PostgreSQL) |
| Maps & location | Google Maps Platform |
| Weather integration | Open-Meteo API |
| API communication | REST APIs |
| Version control | Git, GitHub |

## Run locally

**Prerequisites:** Node.js, npm and Git.

```bash
git clone https://github.com/divyansh805/Suraksha-final-project.git
cd Suraksha-final-project
npm install
npm run dev
```

Configure the environment variables required by your local setup before running the application. Use the variable names expected by the project; never commit API keys, database passwords or service-role credentials.

If the repository separates frontend and backend into different packages, install dependencies and run the scripts from the relevant package directories.

## Responsible use

SURAKSHA is a coordination and decision-support prototype. Information may have different verification levels, such as live, verified, staff-reported, reference or demo data. Unverified information must not be treated as confirmed, and unknown status must remain unknown.

The platform does not replace emergency services, official disaster-management authorities, medical professionals or trained dispatch teams. Always verify facility availability and route conditions with the appropriate authorities before operational use. In an actual emergency, contact local emergency services and follow official instructions.

---

<div align="center">

### SURAKSHA — Care Beyond Crisis

**Connecting care. Coordinating response. Supporting lives.**

</div>
