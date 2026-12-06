import type { IncidentContext, TrainingScenario } from '../src/types/suraksha';
import {
  clearTrainingData,
  createCareClockRecord,
  createFacilityDependency,
  createFamilyCase,
  createIncident,
  createRescueRequest,
  createRescueUnit,
  createRoadDisruption,
  transitionFamilyCase,
  upsertOperationalFacility,
} from './db';

export const INDIA_TRAINING_SCENARIOS: TrainingScenario[] = [
  {
    id: 'sim-flood-chamoli',
    title: 'CHAMOLI MONSOON DISASTER — PREVENT A TREATMENT INTERRUPTION (Chamoli, Uttarakhand)',
    disasterType: 'Flood',
    locationName: 'Chamoli District · Badrinath Highway (NH-7) Corridor',
    stateName: 'Uttarakhand',
    districtName: 'Chamoli',
    lat: 30.4090,
    lng: 79.3210,
    radiusKm: 25,
    isFeaturedDemo: true,
    summary:
      'Chamoli monsoon flooding & landslide blocking Badrinath Highway (NH-7), disrupted power substation, dialysis deadline for Ramesh (1h 45m), RescueTrack Coordinator dispatch approval, and FamilyLink human verification.',
  },
  {
    id: 'sim-flood-assam',
    title: 'Flood Drill — Brahmaputra Medical Corridor (Kamrup, Assam)',
    disasterType: 'Flood',
    locationName: 'Kamrup / Brahmaputra Medical Corridor [SIMULATED DEMO DATA]',
    stateName: 'Assam',
    districtName: 'Kamrup',
    lat: 26.1445,
    lng: 91.7362,
    radiusKm: 25,
    summary: 'Simulated riverine inundation disrupting access roads to a sub-divisional dialysis clinic and oxygen depot in Kamrup.',
  },
  {
    id: 'sim-cyclone-odisha',
    title: 'Cyclone Drill — Coastal Grid & Hospital Backup (Puri, Odisha)',
    disasterType: 'Cyclone',
    locationName: 'Puri Coastal Zone [SIMULATED DEMO DATA]',
    stateName: 'Odisha',
    districtName: 'Puri',
    lat: 19.8135,
    lng: 85.8312,
    radiusKm: 50,
    summary: 'Simulated Category-3 cyclone power grid outage threatening cold-chain insulin storage and ICU backup generators in Puri.',
  },
  {
    id: 'sim-quake-uttarakhand',
    title: 'Earthquake Drill — Mountain Trauma & Road Cutoff (Joshimath, Uttarakhand)',
    disasterType: 'Earthquake',
    locationName: 'Joshimath / Upper Alaknanda Corridor [SIMULATED DEMO DATA]',
    stateName: 'Uttarakhand',
    districtName: 'Chamoli',
    lat: 30.5506,
    lng: 79.566,
    radiusKm: 25,
    summary: 'Simulated seismic shockwave blocking upper mountain corridors and triggering CareClock evacuation & FamilyLink inquiries.',
  },
  {
    id: 'sim-heatwave-rajasthan',
    title: 'Heatwave Drill — Acute Surge & Cold-Chain Stress (Jodhpur, Rajasthan)',
    disasterType: 'Heatwave',
    locationName: 'Jodhpur / Marwar Urban Cluster [SIMULATED DEMO DATA]',
    stateName: 'Rajasthan',
    districtName: 'Jodhpur',
    lat: 26.2389,
    lng: 73.0243,
    radiusKm: 25,
    summary: 'Simulated prolonged 48°C heat dome causing power transformer brownouts and emergency heat-stroke admissions.',
  },
];

export function loadIsolatedTrainingScenario(scenarioId: string, actorName: string): IncidentContext {
  const scenario = INDIA_TRAINING_SCENARIOS.find((s) => s.id === scenarioId) || INDIA_TRAINING_SCENARIOS[0];
  clearTrainingData();

  const incId = `TRN-${scenario.id}-${Date.now().toString().slice(-4)}`;
  const incident = createIncident(
    {
      locationName: scenario.locationName,
      stateName: scenario.stateName,
      districtName: scenario.districtName,
      lat: scenario.lat,
      lng: scenario.lng,
      disasterType: scenario.disasterType,
      radiusKm: scenario.radiusKm,
    },
    `${actorName} (Simulated Demo)`,
    { isTraining: true, trainingScenarioId: scenario.id, customId: incId }
  );

  if (scenario.id === 'sim-flood-chamoli') {
    // 1. RED Hospital: Chamoli / Gopeshwar Referral Unit (Power substation & dialysis offline)
    const chamoliOrigin = upsertOperationalFacility({
      incidentId: incId,
      name: 'Chamoli / Gopeshwar District Referral Hospital',
      facilityType: 'District Hospital',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
      address: 'Gopeshwar – Badrinath Highway (NH-7) Approach, Chamoli',
      phone: '000-SIM-CHM-01',
      lat: 30.4095,
      lng: 79.3198,
      emergencyCapable: true,
      icuBedsTotal: 14,
      icuBedsAvailable: 1,
      dialysisStations: 0,
      dialysisStatus: 'unavailable',
      oxygenAvailableHours: 4.5,
      oxygenStatus: 'limited',
      backupPowerHours: 3.5,
      operationalStatus: 'offline',
      verificationStatus: 'Verified',
      verificationAuthority: 'Chamoli DDMA Training Controller',
      sourceNote: 'Dialysis unit offline after monsoon landslide damaged feeder power substation.',
      verifiedByName: 'Chamoli Demo Coordinator',
    });

    // 2. GREEN Hospital: Karnaprayag Verified Trauma & Dialysis Block (Verified operational alternate)
    upsertOperationalFacility({
      incidentId: incId,
      name: 'Karnaprayag Verified Trauma & Dialysis Block',
      facilityType: 'Sub-District Referral Hospital',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
      address: 'Karnaprayag Bypass Corridor (NH-7 South), Chamoli',
      phone: '000-SIM-CHM-02',
      lat: 30.2598,
      lng: 79.2185,
      emergencyCapable: true,
      icuBedsTotal: 28,
      icuBedsAvailable: 10,
      dialysisStations: 8,
      dialysisStatus: 'available',
      oxygenAvailableHours: 36,
      oxygenStatus: 'available',
      backupPowerHours: 48,
      operationalStatus: 'operational',
      verificationStatus: 'Verified',
      verificationAuthority: 'Chamoli Health Nodal Training Desk',
      sourceNote: 'Verified alternate dialysis stations and LMO oxygen reserve.',
      verifiedByName: 'Chamoli Demo Coordinator',
    });

    // 3. YELLOW Hospital: Joshimath Sub-Divisional Hospital (Limited reserves)
    upsertOperationalFacility({
      incidentId: incId,
      name: 'Joshimath Sub-Divisional Hospital',
      facilityType: 'Sub-Divisional Hospital',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
      address: 'Upper Badrinath Corridor, Joshimath, Chamoli',
      phone: '000-SIM-CHM-03',
      lat: 30.5506,
      lng: 79.5660,
      emergencyCapable: true,
      icuBedsTotal: 10,
      icuBedsAvailable: 2,
      dialysisStations: 2,
      dialysisStatus: 'limited',
      oxygenAvailableHours: 6.5,
      oxygenStatus: 'limited',
      backupPowerHours: 10,
      operationalStatus: 'constrained',
      verificationStatus: 'Verified',
      verificationAuthority: 'Hospital In-charge Training Fixture',
      sourceNote: 'Constrained O₂ & dialysis bays; keep reserved for upper mountain settlements.',
      verifiedByName: 'Chamoli Demo Coordinator',
    });

    // 4. GREY Facility: Unverified Pipalkoti Relief Health Post
    upsertOperationalFacility({
      incidentId: incId,
      name: 'Pipalkoti Monsoon Relief Post',
      facilityType: 'Clinic / First Aid',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
      address: 'Pipalkoti NH-7 Staging Point, Chamoli',
      phone: '000-SIM-CHM-04',
      lat: 30.4310,
      lng: 79.4290,
      emergencyCapable: null,
      icuBedsTotal: null,
      icuBedsAvailable: null,
      dialysisStations: null,
      dialysisStatus: 'unknown',
      oxygenAvailableHours: null,
      oxygenStatus: 'unknown',
      backupPowerHours: null,
      operationalStatus: 'unknown',
      verificationStatus: 'Unverified',
      verificationAuthority: null,
      sourceNote: 'Capacity unknown until hospital staff confirm.',
      verifiedByName: null,
    });

    // CareGraph Registered Dependencies: Power Substation Disrupted + Oxygen Constrained
    createFacilityDependency(
      {
        incidentId: incId,
        facilityId: chamoliOrigin.id,
        facilityName: chamoliOrigin.name,
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        dependencyType: 'power',
        supplierOrAssetName: 'Chamoli 33kV Monsoon-Damaged Substation',
        reserveHours: 3.5,
        corridorName: 'Gopeshwar Substation Feeder Line',
        status: 'disrupted',
        notes: 'Monsoon slope failure damaged 33kV substation feeding dialysis RO plant.',
      },
      'hospital_incharge',
      'Dr. K. Rawat'
    );

    createFacilityDependency(
      {
        incidentId: incId,
        facilityId: chamoliOrigin.id,
        facilityName: chamoliOrigin.name,
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        dependencyType: 'oxygen',
        supplierOrAssetName: 'Chamoli Liquid & Cylinder Oxygen Manifold',
        reserveHours: 4.5,
        corridorName: 'Badrinath Highway (NH-7) Resupply Corridor',
        status: 'constrained',
        notes: 'Cylinder refill truck delayed along Badrinath Highway (NH-7) due to landslide blockage.',
      },
      'coordinator',
      'Chamoli EOC'
    );

    // 3 Distinct Simulated Road Disruptions in Chamoli (Red Blocked, Orange Partial, Yellow Caution + Green Alternate Corridor)
    createRoadDisruption(
      {
        incidentId: incId,
        roadName: 'Badrinath Highway (NH-7) — Birahi / Pipalkoti Stretch',
        segmentLabel: 'Chamoli Town Gate – Birahi Landslide Zone (1.4 km)',
        fromLocation: 'Chamoli Town Gate (NH-7)',
        toLocation: 'Birahi / Pipalkoti Junction',
        districtName: 'Chamoli',
        stateName: 'Uttarakhand',
        obstructionType: 'Landslide / debris',
        severity: 'blocked',
        pathCoords: [
          { lat: 30.4025, lng: 79.3420 },
          { lat: 30.4110, lng: 79.3680 },
          { lat: 30.4220, lng: 79.3910 },
        ],
        alternateRouteLabel: 'Karnaprayag High-Elevation Bypass (NH-7 South to Trauma & Dialysis Block)',
        alternatePathCoords: [
          { lat: 30.4095, lng: 79.3198 },
          { lat: 30.3650, lng: 79.2950 },
          { lat: 30.3120, lng: 79.2540 },
          { lat: 30.2598, lng: 79.2185 },
        ],
        verificationStatus: 'Confirmed blocked',
        sourceName: 'Chamoli PWD & BRO Training Feed',
        notes: 'Full highway blockage due to monsoon boulder slide; ambulance diversion active via Karnaprayag South corridor.',
      },
      'coordinator',
      'Chamoli EOC'
    );

    createRoadDisruption(
      {
        incidentId: incId,
        roadName: 'Gopeshwar – Mandal Link Road',
        segmentLabel: 'Gopeshwar Hospital Approach – Mandal Culvert (Single-lane)',
        fromLocation: 'Gopeshwar District Hospital Gate',
        toLocation: 'Mandal Valley Bridge',
        districtName: 'Chamoli',
        stateName: 'Uttarakhand',
        obstructionType: 'Flooding / waterlogging',
        severity: 'partial',
        pathCoords: [
          { lat: 30.4115, lng: 79.3185 },
          { lat: 30.4320, lng: 79.2980 },
          { lat: 30.4510, lng: 79.2795 },
        ],
        alternateRouteLabel: 'Gopeshwar Upper Ring Road (15 min slower, 4x4 ambulance passable)',
        alternatePathCoords: [
          { lat: 30.4115, lng: 79.3185 },
          { lat: 30.4250, lng: 79.3270 },
          { lat: 30.4490, lng: 79.2920 },
        ],
        verificationStatus: 'Partially disrupted',
        sourceName: 'Chamoli Traffic Control',
        notes: 'Culvert overflow restricting traffic to alternating single-lane emergency passage.',
      },
      'coordinator',
      'Chamoli EOC'
    );

    createRoadDisruption(
      {
        incidentId: incId,
        roadName: 'Karnaprayag – Nandprayag River Bridge Corridor',
        segmentLabel: 'Nandprayag Sangam Bridge (Weight & Flood Caution)',
        fromLocation: 'Nandprayag Bazar',
        toLocation: 'Karnaprayag Sangam Approach',
        districtName: 'Chamoli',
        stateName: 'Uttarakhand',
        obstructionType: 'Bridge / culvert washout',
        severity: 'caution',
        pathCoords: [
          { lat: 30.3325, lng: 79.3160 },
          { lat: 30.3040, lng: 79.2790 },
          { lat: 30.2780, lng: 79.2410 },
        ],
        alternateRouteLabel: 'Langasu – Gauchar Ridge Link (Heavy Oxygen Tanker Detour)',
        verificationStatus: 'Under verification',
        sourceName: 'Chamoli DDMA Bridge Watch',
        notes: 'Bridge abutment scouring under inspection; light 108 ambulances permitted at 20 km/h caution.',
      },
      'coordinator',
      'Chamoli EOC'
    );

    // Primary Hero Case: Fictional Patient Ramesh — Clinician-reviewed Dialysis deadline in 1 hour 45 minutes!
    const rameshDueAt = new Date(Date.now() + 105 * 60_000).toISOString();
    createCareClockRecord(
      {
        incidentId: incId,
        maskedPatientRef: 'Ramesh (PT-CHM-01)',
        facilityId: chamoliOrigin.id,
        facilityName: chamoliOrigin.name,
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        careCategory: 'Dialysis',
        priority: 'critical',
        dueAt: rameshDueAt,
        supplyDependency: 'RO Dialysis Power Substation & Water Loop',
        clinicianNotes:
          'Urgent 4h hemodialysis session due in 1h 45m; Chamoli hospital power substation disrupted and Badrinath Highway corridor blocked. Plan transfer to Karnaprayag Verified Block.',
        assignedClinician: 'Dr. M. Negi',
      },
      'hospital_incharge',
      'Chamoli Demo Controller'
    );

    // Secondary CareClock ORANGE Case
    createCareClockRecord(
      {
        incidentId: incId,
        maskedPatientRef: 'PT-CHM-02 (Initials S.B.)',
        facilityId: chamoliOrigin.id,
        facilityName: chamoliOrigin.name,
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        careCategory: 'Oxygen dependency',
        priority: 'urgent',
        dueAt: new Date(Date.now() + 4.2 * 3_600_000).toISOString(),
        supplyDependency: 'Oxygen Manifold & Cylinder Reserve',
        clinicianNotes:
          'Needs O₂ cylinder refill or transfer before 4.5h manifold reserve runs out.',
        assignedClinician: 'Dr. P. Bisht',
      },
      'hospital_staff',
      'Chamoli Demo Controller'
    );

    // Rescue Units along Chamoli corridor (with simulated GPS enabled for demo walkthrough)
    createRescueUnit(
      {
        incidentId: incId,
        callSign: 'AMB-CHM-108',
        resourceCategory: 'ambulance',
        unitType: '108 Ambulance',
        baseDistrict: 'Chamoli',
        stateName: 'Uttarakhand',
        lastLat: 30.3820,
        lastLng: 79.2990,
        gpsSharingAuthorised: true,
      },
      'Chamoli EOC'
    );

    createRescueUnit(
      {
        incidentId: incId,
        callSign: 'O2-CHM-02',
        resourceCategory: 'oxygen_unit',
        unitType: 'Oxygen Logistics',
        baseDistrict: 'Chamoli',
        stateName: 'Uttarakhand',
        oxygenUnitStatus: 'available',
        lastLat: 30.3100,
        lastLng: 79.2540,
        gpsSharingAuthorised: true,
      },
      'Chamoli EOC'
    );

    // Citizen Rescue Request (training scenario)
    createRescueRequest(
      {
        incidentId: incId,
        citizenAlias: 'Nandprayag Resident',
        category: 'Oxygen / dialysis urgent',
        peopleCount: 1,
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        zoneName: 'Nandprayag / Badrinath Highway (NH-7) Settlement',
        urgency: 'critical',
        clinicalNote:
          'Home oxygen patient cut off from main corridor by monsoon landslide.',
        lat: 30.3322,
        lng: 79.3154,
        locationSource: 'manual_map_pin',
      },
      'citizen',
      'Chamoli Demo Controller'
    );

    // FamilyLink Cases: Missing Person Report + Masked Shelter Candidate Match (never auto-confirmed!)
    const missingRes = createFamilyCase(
      {
        incidentId: incId,
        caseType: 'missing_person',
        maskedSubjectRef: 'FAM-CHM-01 (Older Adult M.)',
        ageBand: 'Older Adult (60+)',
        nonSensitiveDescriptors:
          'Blue rain jacket, woollen cap, separated near Pipalkoti NH-7 shelter.',
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        lastKnownLocation: 'Pipalkoti Bus Stand, Badrinath Highway (NH-7)',
        lastKnownTime: 'Today 09:40 IST',
        consentForNotification: true,
      },
      'citizen',
      'Chamoli Demo Controller'
    );

    const rescuedRes = createFamilyCase(
      {
        incidentId: incId,
        caseType: 'rescued_person',
        maskedSubjectRef: 'SHL-CHM-02 (Older Adult M.)',
        ageBand: 'Older Adult (60+)',
        nonSensitiveDescriptors:
          'Blue rain jacket, woollen cap, safely admitted at Gopeshwar Relief Hall.',
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        lastKnownLocation: 'Gopeshwar Municipal Relief Shelter, Chamoli',
        lastKnownTime: 'Today 11:15 IST',
        shelterOrFacilityName: 'Gopeshwar Municipal Relief Shelter',
        consentForNotification: true,
      },
      'hospital_staff',
      'Chamoli Shelter Desk'
    );

    // Stage candidate match ONLY (awaits human identity verification — never auto-verified)
    transitionFamilyCase(
      missingRes.familyCase.id,
      {
        status: 'candidate_matched',
        linkedCandidateCaseId: rescuedRes.familyCase.id,
        candidateMatchNote: `Possible candidate hint (${rescuedRes.familyCase.trackingCode}) staged for human verification. Do NOT auto-confirm identity.`,
      },
      'coordinator',
      'FamilyLink Hint Engine (Awaiting Staff Confirmation)'
    );

    return incident;
  }

  // Standard secondary India scenarios (strictly TRN-* isolated SIMULATED DEMO DATA)
  const fac1 = upsertOperationalFacility({
    incidentId: incId,
    name: `[SIMULATED DEMO DATA] District Referral Unit — ${scenario.districtName}`,
    facilityType: 'District Hospital',
    stateName: scenario.stateName,
    districtName: scenario.districtName,
    address: `Simulated Referral Corridor, ${scenario.districtName}`,
    phone: '000-SIM-DEMO-01',
    lat: scenario.lat + 0.018,
    lng: scenario.lng + 0.014,
    emergencyCapable: true,
    icuBedsTotal: 24,
    icuBedsAvailable: 4,
    dialysisStations: 8,
    dialysisStatus: 'limited',
    oxygenAvailableHours: 5.5,
    oxygenStatus: 'limited',
    backupPowerHours: 8,
    operationalStatus: 'constrained',
    verificationStatus: 'Verified',
    verificationAuthority: 'Training Drill Controller [SIMULATED DEMO DATA]',
    sourceNote: 'SIMULATED DEMO DATA ONLY — Not real hospital inventory.',
    verifiedByName: 'Training Drill Controller',
  });

  upsertOperationalFacility({
    incidentId: incId,
    name: `[SIMULATED DEMO DATA] Sub-District Receiving Unit — ${scenario.districtName}`,
    facilityType: 'Community Health Centre (CHC)',
    stateName: scenario.stateName,
    districtName: scenario.districtName,
    address: `Simulated Bypass Sector 2, ${scenario.districtName}`,
    phone: '000-SIM-DEMO-02',
    lat: scenario.lat - 0.022,
    lng: scenario.lng - 0.016,
    emergencyCapable: true,
    icuBedsTotal: 8,
    icuBedsAvailable: 2,
    dialysisStations: 4,
    dialysisStatus: 'available',
    oxygenAvailableHours: 24,
    oxygenStatus: 'available',
    backupPowerHours: 36,
    operationalStatus: 'operational',
    verificationStatus: 'Verified',
    verificationAuthority: 'Training Drill Controller [SIMULATED DEMO DATA]',
    sourceNote: 'SIMULATED DEMO DATA ONLY — Alternate simulated receiving unit.',
    verifiedByName: 'Training Drill Controller',
  });

  createFacilityDependency(
    {
      incidentId: incId,
      facilityId: fac1.id,
      facilityName: fac1.name,
      stateName: scenario.stateName,
      district: scenario.districtName,
      dependencyType: 'oxygen',
      supplierOrAssetName: `[SIMULATION] LMO Reserve Plant (${scenario.districtName})`,
      reserveHours: 5.5,
      corridorName: `${scenario.districtName} Bypass NH Approach`,
      status: 'constrained',
      notes: 'Simulated drill dependency: incoming oxygen resupply delayed by 3h due to access bottleneck.',
    },
    'hospital_incharge',
    'Training Drill Controller'
  );

  createRoadDisruption(
    {
      incidentId: incId,
      roadName: `${scenario.districtName} Hospital Link Highway`,
      segmentLabel: 'Civil Lines – River Bridge Segment',
      districtName: scenario.districtName,
      stateName: scenario.stateName,
      obstructionType: scenario.disasterType === 'Earthquake' ? 'Landslide / debris' : 'Flooding / waterlogging',
      pathCoords: [
        { lat: scenario.lat + 0.008, lng: scenario.lng + 0.004 },
        { lat: scenario.lat + 0.016, lng: scenario.lng + 0.011 },
      ],
      verificationStatus: 'Confirmed blocked',
      sourceName: 'SIMULATION — Training Drill Road Feed',
      notes: 'Simulated route disruption for training drill.',
    },
    'coordinator',
    'Training Drill Controller'
  );

  createCareClockRecord(
    {
      incidentId: incId,
      maskedPatientRef: 'SIM-PT-01',
      facilityId: fac1.id,
      facilityName: fac1.name,
      stateName: scenario.stateName,
      district: scenario.districtName,
      careCategory: 'Dialysis',
      priority: 'critical',
      dueAt: new Date(Date.now() + 2.5 * 3_600_000).toISOString(),
      supplyDependency: 'RO Power & Water Supply',
      clinicianNotes: 'Simulated CareClock training entry: patient due for 4-hour hemodialysis session.',
      assignedClinician: 'Dr. Drill Clinician',
    },
    'hospital_incharge',
    'Training Drill Controller'
  );

  createCareClockRecord(
    {
      incidentId: incId,
      maskedPatientRef: 'SIM-PT-02',
      facilityId: fac1.id,
      facilityName: fac1.name,
      stateName: scenario.stateName,
      district: scenario.districtName,
      careCategory: 'Insulin / Cold-chain',
      priority: 'urgent',
      dueAt: new Date(Date.now() + 4.5 * 3_600_000).toISOString(),
      supplyDependency: '2–8°C Cold-Chain Backup',
      clinicianNotes: 'Simulated CareClock training entry: cold-chain battery transfer drill.',
      assignedClinician: 'Duty Medical Officer (Drill)',
    },
    'hospital_staff',
    'Training Drill Controller'
  );

  createRescueUnit(
    {
      incidentId: incId,
      callSign: 'SIM-108-ALS-01',
      resourceCategory: 'ambulance',
      unitType: '108 Ambulance',
      baseDistrict: scenario.districtName,
      stateName: scenario.stateName,
      lastLat: scenario.lat + 0.009,
      lastLng: scenario.lng - 0.011,
      gpsSharingAuthorised: true,
    },
    'Training Drill Controller'
  );

  createRescueRequest(
    {
      incidentId: incId,
      citizenAlias: 'SIM-Caller-01',
      category: 'Oxygen / dialysis urgent',
      peopleCount: 2,
      stateName: scenario.stateName,
      district: scenario.districtName,
      zoneName: `Sector 4 Colony, ${scenario.districtName} [SIMULATION]`,
      urgency: 'critical',
      clinicalNote: 'Simulated urgent oxygen & evacuation request for training drill.',
      lat: scenario.lat - 0.011,
      lng: scenario.lng + 0.009,
      locationSource: 'manual_map_pin',
    },
    'citizen',
    'Training Drill Controller'
  );

  createFamilyCase(
    {
      incidentId: incId,
      caseType: 'missing_person',
      maskedSubjectRef: 'SIM-FAM-01 (Older Adult)',
      ageBand: 'Older Adult (60+)',
      nonSensitiveDescriptors: 'Blue shawl, walking stick, separated near district bus terminal.',
      stateName: scenario.stateName,
      district: scenario.districtName,
      lastKnownLocation: `${scenario.districtName} Central Terminal`,
      lastKnownTime: 'Today 09:30 IST',
      consentForNotification: true,
    },
    'citizen',
    'Training Drill Controller'
  );

  return incident;
}
