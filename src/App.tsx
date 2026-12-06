import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { ShieldAlert, AlertTriangle, ExternalLink, PhoneCall, RefreshCw, X } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { ReportsAnalyticsPage } from './components/app/ReportsAnalyticsPage';
import { RoleSelectorModal } from './components/app/RoleSelectorModal';
import { GuidedDemoStepper, type GuidedDemoStep } from './components/demo/GuidedDemoStepper';
import {
  TryDemoRoleModal,
  type TryDemoSelectedRole,
} from './components/demo/TryDemoRoleModal';
import type { IncidentFormDraft } from './components/incident/LocationSelectorBar';
import { InternalLayout, type CitizenQuickActionKind } from './components/layout/InternalLayout';
import { LandingPage } from './components/landing/LandingPage';
import { RescueAdminCommandCenter } from './components/command/RescueAdminCommandCenter';
import { HospitalCareClockView } from './components/hospital/HospitalCareClockView';
import { CareGraphWorkspace } from './components/modules/CareGraphWorkspace';
import { FamilyLinkWorkspace } from './components/modules/FamilyLinkWorkspace';
import { RescueTrackWorkspace } from './components/modules/RescueTrackWorkspace';
import { CenteredModal } from './components/ui/CenteredModal';
import { ToastProvider, useToast } from './components/ui/ToastProvider';
import { NATIONAL_EMERGENCY_HELPLINES } from './data/indianHelplines';
import { useLanguage } from './i18n/LanguageContext';
import { syncPendingOfflineRequests } from './services/offlineQueue';
import { evaluatePathAccess } from './utils/roleAccess';
import {
  clearStaffBearerToken,
  createIncident,
  exitGuidedDemo,
  fetchAuthStatus,
  fetchCareClockData,
  fetchFacilityDependencies,
  fetchFamilyLinkForStaff,
  fetchIncidents,
  fetchIndiaSources,
  fetchLocalOperationalFacilities,
  fetchRescueRequestsForStaff,
  fetchRescueUnits,
  fetchRoadDisruptions,
  fetchTop10Priorities,
  fetchTrainingScenarios,
  getStaffBearerToken,
  loadTrainingScenario,
  logoutStaffAccount,
  mergeOperationalWithDirectory,
  resetTrainingMode,
  setStaffBearerToken,
  startGuidedDemo,
} from './services/surakshaApi';
import { RESCUETRACK_DEMO_SESSION_STORAGE_KEY } from './components/rescuetrack/EmergencyAssistancePanel';
import { fetchSupabaseStateHospitals } from './services/supabaseReference';
import type {
  AuthSessionState,
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  FamilyLinkCandidateSuggestion,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  InternalSidebarSection,
  NavSectionId,
  OperationalFacility,
  PrefilledTransportPlan,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SupportedLanguage,
  Top10PriorityItem,
  TrainingScenario,
  UserRole,
} from './types/suraksha';

const GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

const DEFAULT_AUTH_SESSION: AuthSessionState = {
  hasInitialAdmin: false,
  authenticatedUser: null,
  activeRole: 'citizen',
  sessionExpiresAt: null,
  adminOverrideEnvEnabled: false,
};

function resolveCitizenSectionFromPath(pathname: string): InternalSidebarSection | null {
  const cleanPath = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  if (cleanPath.startsWith('/caregraph')) return 'caregraph';
  if (cleanPath.startsWith('/rescuetrack')) return 'rescuetrack';
  if (cleanPath.startsWith('/familylink')) return 'familylink';
  if (cleanPath.startsWith('/reports')) return 'reports';
  return null;
}

const IndiaHelplinesModal: React.FC<{
  open: boolean;
  onClose: () => void;
  language: SupportedLanguage;
}> = ({ open, onClose, language }) => {
  const hi = language === 'hi';
  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-lg"
      icon={<PhoneCall className="w-4 h-4 text-[#D94B4B]" />}
      title={hi ? 'आधिकारिक भारतीय आपातकालीन हेल्पलाइन' : 'Official Indian Emergency Helplines'}
      subtitle={
        hi
          ? 'गंभीर आपात स्थिति में तुरंत कॉल करें — SURAKSHA केवल समन्वय में मदद करता है और 112 / 108 का विकल्प नहीं है।'
          : 'Dial immediately in life-threatening emergencies — SURAKSHA supports coordination and never replaces 112 / 108.'
      }
    >
      <div className="space-y-2.5">
        {NATIONAL_EMERGENCY_HELPLINES.map((h) => (
          <div
            key={h.number}
            className="p-3.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F8FC] dark:bg-[#0D2134] flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[15px] font-bold text-[#102A43] dark:text-white">
                {hi ? h.labelHi : h.labelEn}
              </div>
              <div className="text-[13px] text-slate-600 dark:text-slate-300">{h.scope}</div>
              {h.officialPortal && (
                <a
                  href={h.officialPortal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#087E8B] hover:underline mt-1"
                >
                  <span>{hi ? 'आधिकारिक पोर्टल' : 'Official Portal'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <a
              href={`tel:${h.number}`}
              className="px-4 py-2 rounded-full bg-[#E04444] hover:bg-[#C93333] text-white text-sm font-extrabold tabular-nums shrink-0 shadow-xs transition-colors"
            >
              {h.number}
            </a>
          </div>
        ))}
      </div>
    </CenteredModal>
  );
};

const SurakshaAppShellController: React.FC<{
  language: SupportedLanguage;
  onToggleLanguage: (lang: SupportedLanguage) => void;
  quotaExhausted: boolean;
  mapsAvailable: boolean;
  mapsErrorDetail?: string | null;
}> = ({ language, onToggleLanguage, quotaExhausted, mapsAvailable, mapsErrorDetail }) => {
  const { pushToast } = useToast();

  const [viewMode, setViewMode] = useState<'landing' | 'workspace'>('landing');
  const [activeSection, setActiveSection] = useState<InternalSidebarSection>('caregraph');
  const [darkMode, setDarkMode] = useState(false);

  const [authSession, setAuthSession] = useState<AuthSessionState>(DEFAULT_AUTH_SESSION);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [staffLoginInitial, setStaffLoginInitial] = useState(false);
  const [helplinesOpen, setHelplinesOpen] = useState(false);

  const [guidedDemoActive, setGuidedDemoActive] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [tryDemoModalOpen, setTryDemoModalOpen] = useState(false);
  const [tryDemoBusyRole, setTryDemoBusyRole] = useState<TryDemoSelectedRole | null>(null);
  const [careGraphCareClockFocus, setCareGraphCareClockFocus] = useState(false);
  const [prefilledTransportPlan, setPrefilledTransportPlan] = useState<PrefilledTransportPlan | null>(null);
  const [rescueFormSignal, setRescueFormSignal] = useState(0);
  const [rescueTrackerSignal, setRescueTrackerSignal] = useState(0);
  const [familyIntakeSignal, setFamilyIntakeSignal] = useState(0);
  const savedPreDemoSessionRef = useRef<{ token: string | null; incident: IncidentContext | null } | null>(null);

  const [savedIncidents, setSavedIncidents] = useState<IncidentContext[]>([]);
  const [activeIncident, setActiveIncident] = useState<IncidentContext | null>(null);
  const [commandFormDraft, setCommandFormDraft] = useState<IncidentFormDraft | null>(null);
  const [trainingScenarios, setTrainingScenarios] = useState<TrainingScenario[]>([]);
  const [indiaSources, setIndiaSources] = useState<IndiaSourcesPayload | null>(null);
  const [refreshingSources, setRefreshingSources] = useState(false);

  const [operationalFacilities, setOperationalFacilities] = useState<OperationalFacility[]>([]);
  const [discoveredPlaces, setDiscoveredPlaces] = useState<DiscoveredPlaceFacility[]>([]);
  const [dependencies, setDependencies] = useState<AuthorisedFacilityDependency[]>([]);
  const [careClockRecords, setCareClockRecords] = useState<CareClockRecord[]>([]);
  const [careClockAlerts, setCareClockAlerts] = useState<CareClockAlert[]>([]);
  const [rescueRequests, setRescueRequests] = useState<RescueRequest[]>([]);
  const [rescueUnits, setRescueUnits] = useState<RescueUnit[]>([]);
  const [familyCases, setFamilyCases] = useState<FamilyLinkCase[]>([]);
  const [familyCandidates, setFamilyCandidates] = useState<FamilyLinkCandidateSuggestion[]>([]);
  const [roadDisruptions, setRoadDisruptions] = useState<RoadDisruption[]>([]);
  const [top10, setTop10] = useState<Top10PriorityItem[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const syncPath = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  const role: UserRole = authSession.activeRole;
  const isCitizen = role === 'citizen';
  const trainingMode = Boolean(activeIncident?.isTraining);
  const deniedRoute = authLoaded ? evaluatePathAccess(currentPath, role) : null;

  useEffect(() => {
    if (isCitizen && careGraphCareClockFocus) {
      setCareGraphCareClockFocus(false);
    }
  }, [isCitizen, careGraphCareClockFocus]);

  const refreshSeqRef = useRef(0);

  const refreshWorkspaceData = useCallback(
    async (incidentOverride?: IncidentContext | null, roleOverride?: UserRole) => {
      const targetIncident = incidentOverride !== undefined ? incidentOverride : activeIncident;
      const targetRole = roleOverride || role;
      const incidentId = targetIncident?.id || null;
      const seq = ++refreshSeqRef.current;

      if (
        (targetRole === 'hospital_staff' || targetRole === 'rescue_admin') &&
        !targetIncident?.isTraining
      ) {
        return;
      }

      setDirectoryLoading(true);
      setDirectoryError(null);
      let directoryFetchErr: string | null = null;
      const stateHospitalsPromise = targetIncident?.stateName
        ? fetchSupabaseStateHospitals(targetIncident.stateName, 0, targetIncident.districtName).catch((err) => {
            directoryFetchErr =
              err instanceof Error
                ? err.message
                : 'Unable to reach Supabase state hospital directory.';
            return [];
          })
        : Promise.resolve([]);

      try {
        const canCareClock =
          targetRole !== 'citizen' &&
          ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(targetRole);
        const canFamily =
          targetRole !== 'citizen' &&
          ['hospital_incharge', 'coordinator', 'admin'].includes(targetRole);

        const [
          sourcesRes,
          localFacRes,
          depsRes,
          roadsRes,
          top10Res,
          ccRes,
          unitsRes,
          reqsRes,
          famRes,
          stateHospitals,
        ] = await Promise.all([
          fetchIndiaSources(incidentId).catch(() => null),
          fetchLocalOperationalFacilities(incidentId).catch(() => ({ facilities: [] })),
          fetchFacilityDependencies(incidentId).catch(() => ({ dependencies: [] })),
          fetchRoadDisruptions(incidentId).catch(() => ({ disruptions: [] })),
          fetchTop10Priorities(incidentId).catch(() => ({ top10: [] })),
          canCareClock
            ? fetchCareClockData(incidentId).catch(() => ({ records: [], alerts: [] }))
            : Promise.resolve({ records: [], alerts: [] }),
          targetRole !== 'citizen' || targetIncident?.isTraining
            ? fetchRescueUnits(incidentId).catch(() => ({ units: [] }))
            : Promise.resolve({ units: [] }),
          targetRole !== 'citizen'
            ? fetchRescueRequestsForStaff(incidentId).catch(() => ({ requests: [] }))
            : Promise.resolve({ requests: [] }),
          canFamily
            ? fetchFamilyLinkForStaff(incidentId).catch(() => ({ cases: [], candidateSuggestions: [] }))
            : Promise.resolve({ cases: [], candidateSuggestions: [] }),
          stateHospitalsPromise,
        ]);

        if (seq !== refreshSeqRef.current) return;

        if (sourcesRes) setIndiaSources(sourcesRes);
        setOperationalFacilities(
          stateHospitals.length > 0
            ? mergeOperationalWithDirectory(localFacRes.facilities, stateHospitals)
            : localFacRes.facilities
        );
        setDependencies(depsRes.dependencies);
        setRoadDisruptions(roadsRes.disruptions);
        setTop10(top10Res.top10);
        setCareClockRecords(ccRes.records);
        setCareClockAlerts(ccRes.alerts);
        setRescueUnits(unitsRes.units);
        setRescueRequests(reqsRes.requests);
        setFamilyCases(famRes.cases);
        setFamilyCandidates(famRes.candidateSuggestions);
        if (stateHospitals.length === 0 && directoryFetchErr) {
          setDirectoryError(directoryFetchErr);
        }
      } catch {
        // Offline / transient network errors fall back gracefully
      } finally {
        if (seq === refreshSeqRef.current) {
          setDirectoryLoading(false);
        }
      }
    },
    [activeIncident, role]
  );

  const handleRetryDirectory = useCallback(async () => {
    await refreshWorkspaceData();
  }, [refreshWorkspaceData]);

  const bootstrapAll = useCallback(async () => {
    try {
      const [auth, incRes, scenRes] = await Promise.all([
        fetchAuthStatus().catch(() => DEFAULT_AUTH_SESSION),
        fetchIncidents(false).catch(() => ({ incidents: [] })),
        fetchTrainingScenarios().catch(() => ({ scenarios: [] })),
      ]);
      setAuthSession(auth);
      setAuthLoaded(true);
      const liveIncidents = incRes.incidents.filter((i) => !i.isTraining);
      setSavedIncidents(liveIncidents);
      setTrainingScenarios(scenRes.scenarios);

      const directSection = resolveCitizenSectionFromPath(window.location.pathname || '/');
      if (directSection && !evaluatePathAccess(window.location.pathname || '/', auth.activeRole)) {
        setActiveSection(directSection);
        setViewMode('workspace');
      }

      const initialInc = liveIncidents[0] || null;
      setActiveIncident(initialInc);
      await refreshWorkspaceData(initialInc, auth.activeRole);
    } catch {
      setAuthLoaded(true);
      // Keep UI functional offline
    }
  }, [refreshWorkspaceData]);

  useEffect(() => {
    void bootstrapAll();
    if (navigator.onLine) {
      void syncPendingOfflineRequests().then((synced) => {
        if (synced.length > 0) {
          pushToast('Offline requests synced', 'success', `${synced.length} queued request(s) uploaded cleanly.`);
          void refreshWorkspaceData();
        }
      });
    }
  }, []);

  const handleSessionChanged = async () => {
    const auth = await fetchAuthStatus().catch(() => DEFAULT_AUTH_SESSION);
    setAuthSession(auth);
    await refreshWorkspaceData(activeIncident, auth.activeRole);
    if (auth.authenticatedUser) {
      setViewMode('workspace');
    } else if (careGraphCareClockFocus) {
      setCareGraphCareClockFocus(false);
    }
    const activeToastTitle =
      auth.activeRole === 'hospital_staff'
        ? language === 'hi'
          ? 'अस्पताल CareClock सत्र सक्रिय है'
          : 'Hospital CareClock session active'
        : auth.activeRole === 'rescue_admin'
          ? language === 'hi'
            ? 'रेस्क्यू एडमिन कमांड सेंटर सक्रिय है'
            : 'Rescue Admin Command Center active'
          : auth.authenticatedUser
            ? language === 'hi'
              ? 'अस्पताल स्टाफ सत्र सक्रिय है'
              : 'Hospital Worker session active'
            : language === 'hi'
              ? 'नागरिक प्रोफ़ाइल सक्रिय है'
              : 'Switched to Citizen Profile';
    pushToast(
      activeToastTitle,
      'info',
      auth.authenticatedUser
        ? `${auth.authenticatedUser.fullName} (${auth.activeRole.replace(/_/g, ' ')})`
        : language === 'hi'
          ? 'सार्वजनिक नागरिक पहुँच सक्रिय है।'
          : 'Public Citizen access active.'
    );
  };

  const handleSelectExistingIncident = (inc: IncidentContext) => {
    setActiveIncident(inc);
    setDiscoveredPlaces([]);
    void refreshWorkspaceData(inc, role);
  };

  const handleAnalyseLocation = async (input: CreateIncidentInput) => {
    const res = await createIncident(input);
    const created = res.incident;
    setSavedIncidents((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
    setActiveIncident(created);
    setDiscoveredPlaces([]);
    await refreshWorkspaceData(created, role);
    pushToast(
      'Location context updated',
      'success',
      `${created.locationName} (${created.districtName}, ${created.stateName})`
    );
  };

  const handleMoveIncidentPin = async (coords: { lat: number; lng: number }) => {
    const base = activeIncident;
    const res = await createIncident({
      locationName: base ? `${base.locationName} (Refined Pin)` : `Pinned Zone (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`,
      stateName: base?.stateName || 'India',
      districtName: base?.districtName || 'Refined Pin Zone',
      lat: coords.lat,
      lng: coords.lng,
      disasterType: base?.disasterType || 'Flood',
      radiusKm: base?.radiusKm || 25,
    });
    const updated = res.incident;
    setSavedIncidents((prev) => [updated, ...prev.filter((i) => i.id !== updated.id)]);
    setActiveIncident(updated);
    setDiscoveredPlaces([]);
    await refreshWorkspaceData(updated, role);
    pushToast('Disaster pin repositioned', 'info', `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`);
  };

  const handleOpenTryDemoModal = () => {
    setTryDemoModalOpen(true);
  };

  const handleStartDemoWithRole = async (selectedRole: TryDemoSelectedRole) => {
    setDemoBusy(true);
    setTryDemoBusyRole(selectedRole);
    try {
      if (!activeIncident?.isTraining && !savedPreDemoSessionRef.current) {
        savedPreDemoSessionRef.current = {
          token: getStaffBearerToken(),
          incident: activeIncident && !activeIncident.isTraining ? activeIncident : null,
        };
      }
      const res = await startGuidedDemo(selectedRole);
      const inc = res.incident;

      if (selectedRole === 'citizen') {
        clearStaffBearerToken();
        setAuthSession({
          ...DEFAULT_AUTH_SESSION,
          authenticatedUser: null,
          activeRole: 'citizen',
          sessionExpiresAt: null,
        });
        setCareGraphCareClockFocus(false);
        setActiveSection('caregraph');
      } else {
        const auth = await fetchAuthStatus().catch(() => ({
          ...DEFAULT_AUTH_SESSION,
          authenticatedUser: res.user,
          activeRole: selectedRole,
          sessionExpiresAt: res.expiresAt,
        }));
        setAuthSession({
          ...auth,
          authenticatedUser: auth.authenticatedUser || res.user,
          activeRole: selectedRole,
          sessionExpiresAt: auth.sessionExpiresAt || res.expiresAt,
        });
        setCareGraphCareClockFocus(selectedRole === 'hospital_staff');
        setActiveSection(selectedRole === 'rescue_admin' ? 'rescuetrack' : 'caregraph');
      }

      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
        setCurrentPath('/');
      }
      setSavedIncidents((prev) => [inc, ...prev.filter((i) => i.id !== inc.id)]);
      setActiveIncident(inc);
      setDiscoveredPlaces([]);
      setViewMode('workspace');
      setGuidedDemoActive(true);
      setTryDemoModalOpen(false);
      await refreshWorkspaceData(inc, selectedRole);

      const roleSummary =
        selectedRole === 'citizen'
          ? 'Citizen view in Chamoli, Uttarakhand'
          : selectedRole === 'rescue_admin'
            ? 'Rescue Admin Command Center in Chamoli, Uttarakhand'
            : 'Hospital Staff CareClock in Chamoli, Uttarakhand';
      pushToast(
        'Training Demo Active',
        'warning',
        `CHAMOLI FLOOD SCENARIO · ${roleSummary} (isolated from live records).`
      );
    } catch (err) {
      pushToast('Demo error', 'error', err instanceof Error ? err.message : 'Unable to start Chamoli demo.');
    } finally {
      setDemoBusy(false);
      setTryDemoBusyRole(null);
    }
  };

  const handleStartTrainingScenario = async (scenarioId: string) => {
    if (scenarioId === 'sim-flood-chamoli') {
      handleOpenTryDemoModal();
      return;
    }
    try {
      const res = await loadTrainingScenario(scenarioId);
      const inc = res.incident;
      setSavedIncidents((prev) => [inc, ...prev.filter((i) => i.id !== inc.id)]);
      setActiveIncident(inc);
      setDiscoveredPlaces([]);
      await refreshWorkspaceData(inc, role);
      pushToast('Isolated Training Drill Loaded', 'warning', `${inc.locationName} — SIMULATED DEMO DATA only.`);
    } catch (err) {
      pushToast('Training drill error', 'error', err instanceof Error ? err.message : 'Unable to start drill.');
    }
  };

  const handleExitTrainingMode = async () => {
    try {
      await exitGuidedDemo();
      const restored = savedPreDemoSessionRef.current;
      savedPreDemoSessionRef.current = null;
      if (restored?.token) {
        setStaffBearerToken(restored.token);
      } else {
        clearStaffBearerToken();
      }
      const [auth, incRes] = await Promise.all([
        fetchAuthStatus().catch(() => DEFAULT_AUTH_SESSION),
        fetchIncidents(false).catch(() => ({ incidents: [] })),
      ]);
      setAuthSession(auth);
      setSavedIncidents(incRes.incidents);
      const nextLive =
        (restored?.incident && incRes.incidents.find((i) => i.id === restored.incident?.id)) ||
        incRes.incidents[0] ||
        null;
      setActiveIncident(nextLive);
      setDiscoveredPlaces([]);
      setGuidedDemoActive(false);
      setCareGraphCareClockFocus(false);
      setViewMode('landing');
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
        setCurrentPath('/');
      }
      await refreshWorkspaceData(nextLive, auth.activeRole);
      pushToast('Exited Training Demo', 'success', 'Exited Chamoli training demo and restored live workspace scope.');
    } catch (err) {
      pushToast('Exit Demo error', 'error', err instanceof Error ? err.message : 'Unable to exit demo cleanly.');
    }
  };

  const handleResetDemoScenario = async () => {
    try {
      await resetTrainingMode();
      try {
        sessionStorage.removeItem(RESCUETRACK_DEMO_SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      if (activeIncident?.isTraining) {
        await handleExitTrainingMode();
      } else {
        const incRes = await fetchIncidents(false).catch(() => ({ incidents: [] }));
        const liveOnly = incRes.incidents.filter((i) => !i.isTraining);
        setSavedIncidents(liveOnly);
      }
      pushToast(
        'Chamoli Scenario Reset',
        'success',
        'Training sandbox cleared cleanly. Live records remain untouched.'
      );
    } catch (err) {
      pushToast('Reset Demo Error', 'error', err instanceof Error ? err.message : 'Unable to reset Chamoli scenario.');
    }
  };

  const handleRestartActiveDemo = async () => {
    const activeDemoRole: TryDemoSelectedRole =
      role === 'rescue_admin'
        ? 'rescue_admin'
        : role === 'hospital_staff'
          ? 'hospital_staff'
          : 'citizen';
    try {
      await resetTrainingMode();
      try {
        sessionStorage.removeItem(RESCUETRACK_DEMO_SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      await handleStartDemoWithRole(activeDemoRole);
    } catch (err) {
      pushToast('Reset Demo Error', 'error', err instanceof Error ? err.message : 'Unable to restart Chamoli demo.');
    }
  };

  const handleSelectDemoStep = (step: GuidedDemoStep) => {
    setCareGraphCareClockFocus(step.careGraphTab === 'careclock');
    setActiveSection(step.section);
  };

  const handleOpenProfileChooser = (hospitalWorkerDirect = false) => {
    if (trainingMode) {
      pushToast(
        'Demo Role Locked',
        'info',
        'Active demo sessions remain locked to the selected role. Click Exit Demo to switch roles.'
      );
      return;
    }
    setStaffLoginInitial(hospitalWorkerDirect);
    setAuthModalOpen(true);
  };

  const handleRefreshIndiaSources = async () => {
    setRefreshingSources(true);
    try {
      const updated = await fetchIndiaSources(activeIncident?.id ?? null, true);
      setIndiaSources(updated);
      pushToast(
        'Indian Data Sources Refreshed',
        'success',
        `NDMA SACHET returned ${updated.sachetAlerts.length} active non-expired alert(s).`
      );
    } catch (err) {
      pushToast(
        'Source Refresh Limited',
        'warning',
        err instanceof Error ? err.message : 'Unable to force-refresh Indian sources right now.'
      );
    } finally {
      setRefreshingSources(false);
    }
  };

  const mapNavSection = (sec: NavSectionId): InternalSidebarSection => {
    if (sec === 'rescuetrack') return 'rescuetrack';
    if (sec === 'familylink') return 'familylink';
    if (sec === 'reports' || sec === 'sources') return 'reports';
    return 'caregraph';
  };

  const handleEnterPlatform = (preferredRole?: UserRole, targetSection: NavSectionId = 'caregraph') => {
    if (targetSection === 'careclock' && role === 'citizen') {
      handleOpenProfileChooser(true);
      return;
    }
    if (preferredRole && preferredRole !== 'citizen' && authSession.activeRole === 'citizen') {
      handleOpenProfileChooser(true);
      return;
    }
    setCareGraphCareClockFocus(targetSection === 'careclock');
    setActiveSection(mapNavSection(targetSection));
    setViewMode('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToLanding = () => {
    setCareGraphCareClockFocus(false);
    setViewMode('landing');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
      setCurrentPath('/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {quotaExhausted && (
        <div className="bg-[#F28C38]/15 border-b border-[#F28C38]/40 text-[#9A3412] dark:text-[#FDBA74] px-4 py-2 text-xs sm:text-[13px] font-semibold flex flex-wrap items-center justify-center gap-1.5 z-50 text-center">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {language === 'hi' ? (
              <>
                Google Maps API का दैनिक कोटा पूरा हो गया है। भारतीय क्षेत्र चयन और सहेजी गई अस्पताल निर्देशिका पूरी तरह सक्रिय हैं।
              </>
            ) : (
              <>
                You have exceeded your quota for the Maps JavaScript API. Visit the{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-bold hover:opacity-80"
                >
                  maps developer site
                </a>{' '}
                to learn how to enable higher limits. Manual Indian zone selection and saved hospital directories remain active.
              </>
            )}
          </span>
        </div>
      )}
      {!quotaExhausted && mapsErrorDetail && (
        <div className="bg-[#D94B4B]/12 border-b border-[#D94B4B]/35 text-[#B91C1C] dark:text-[#FCA5A5] px-4 py-2 text-xs sm:text-[13px] font-semibold flex flex-wrap items-center justify-center gap-2 z-50 text-center">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{mapsErrorDetail}</span>
        </div>
      )}

      {deniedRoute ? (
        <div className="min-h-screen bg-[#F4F7FA] dark:bg-[#0B1929] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#102A43] border border-[#D94B4B]/40 p-6 shadow-xl text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#D94B4B]/12 text-[#D94B4B] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#D94B4B]">
                403 · {language === 'hi' ? 'पहुँच अस्वीकृत' : 'Access Denied'}
              </div>
              <h1 className="font-display text-xl font-bold text-[#102A43] dark:text-white">
                {language === 'hi' ? 'अनधिकृत मार्ग अवरुद्ध' : 'Restricted Operational Route'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {language === 'hi' ? deniedRoute.reasonHi : deniedRoute.reasonEn}
              </p>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 pt-1">
                {deniedRoute.path}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.history.replaceState({}, '', '/');
                  setCurrentPath('/');
                }
                setViewMode(authSession.authenticatedUser ? 'workspace' : 'landing');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold transition-colors"
            >
              {language === 'hi' ? 'अनुमत दृश्य पर वापस जाएँ' : 'Return to Allowed View'}
            </button>
          </div>
        </div>
      ) : viewMode === 'landing' ? (
        <LandingPage
          indiaSources={indiaSources}
          language={language}
          authSession={authSession}
          onSessionChanged={handleSessionChanged}
          onToggleLanguage={onToggleLanguage}
          onOpenProfileChooser={() => handleOpenProfileChooser(false)}
          onEnterPlatform={handleEnterPlatform}
          onStartGuidedDemo={handleOpenTryDemoModal}
          onOpenHospitalLogin={() => handleOpenProfileChooser(true)}
          onOpenHelplines={() => setHelplinesOpen(true)}
          onRefreshSources={handleRefreshIndiaSources}
          refreshingSources={refreshingSources}
          demoBusy={demoBusy}
        />
      ) : authSession.authenticatedUser && role === 'hospital_staff' ? (
        <HospitalCareClockView
          user={authSession.authenticatedUser}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onBackToLanding={handleBackToLanding}
          trainingIncidentId={activeIncident?.isTraining ? activeIncident.id : null}
          topBanner={
            activeIncident?.isTraining && (guidedDemoActive || trainingMode) ? (
              <GuidedDemoStepper
                currentRole={role}
                activeIncident={activeIncident}
                switchingRole={demoBusy}
                onOpenTryDemoModal={handleOpenTryDemoModal}
                onRestartDemo={handleRestartActiveDemo}
                onExitDemo={handleExitTrainingMode}
              />
            ) : undefined
          }
          onLogout={async () => {
            if (activeIncident?.isTraining) {
              await handleExitTrainingMode();
              return;
            }
            await logoutStaffAccount();
            await handleSessionChanged();
            setViewMode('landing');
          }}
        />
      ) : authSession.authenticatedUser && role === 'rescue_admin' ? (
        <RescueAdminCommandCenter
          user={authSession.authenticatedUser}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onBackToLanding={handleBackToLanding}
          trainingIncidentId={activeIncident?.isTraining ? activeIncident.id : null}
          topBanner={
            activeIncident?.isTraining && (guidedDemoActive || trainingMode) ? (
              <GuidedDemoStepper
                currentRole={role}
                activeIncident={activeIncident}
                switchingRole={demoBusy}
                onOpenTryDemoModal={handleOpenTryDemoModal}
                onRestartDemo={handleRestartActiveDemo}
                onExitDemo={handleExitTrainingMode}
              />
            ) : undefined
          }
          onLogout={async () => {
            if (activeIncident?.isTraining) {
              await handleExitTrainingMode();
              return;
            }
            await logoutStaffAccount();
            await handleSessionChanged();
            setViewMode('landing');
          }}
          mapsAvailable={mapsAvailable}
          quotaExhausted={quotaExhausted}
        />
      ) : (
        <InternalLayout
          activeSection={activeSection}
          onSelectSection={(sec) => {
            setCareGraphCareClockFocus(false);
            setActiveSection(sec);
          }}
          onBackToLanding={handleBackToLanding}
          language={language}
          onToggleLanguage={onToggleLanguage}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          authSession={authSession}
          onOpenAuthModal={() => handleOpenProfileChooser(false)}
          onLogout={async () => {
            await logoutStaffAccount();
            await handleSessionChanged();
          }}
          onOpenHelplines={() => setHelplinesOpen(true)}
          onCitizenQuickAction={(action: CitizenQuickActionKind) => {
            if (action === 'get_help') {
              setActiveSection('rescuetrack');
              setRescueFormSignal((s) => s + 1);
            } else if (action === 'track_request') {
              setActiveSection('rescuetrack');
              setRescueTrackerSignal((s) => s + 1);
            } else if (action === 'find_family') {
              setActiveSection('familylink');
              setFamilyIntakeSignal((s) => s + 1);
            }
          }}
          activeIncident={activeIncident}
          trainingMode={trainingMode}
          trainingScenarios={trainingScenarios}
          onStartTrainingScenario={handleStartTrainingScenario}
          onStartGuidedDemo={handleOpenTryDemoModal}
          onRestartGuidedDemo={handleRestartActiveDemo}
          onSelectDemoStep={handleSelectDemoStep}
          demoBusy={demoBusy}
          onExitTrainingMode={handleExitTrainingMode}
          onRefreshAll={() => refreshWorkspaceData()}
          top10={top10}
          careClockAlerts={careClockAlerts}
          indiaSources={indiaSources}
        >
          {activeSection === 'caregraph' && (
            <CareGraphWorkspace
              activeIncident={activeIncident}
              savedIncidents={savedIncidents}
              sachetAlerts={indiaSources?.matchedIncidentAlerts || []}
              externalHazards={indiaSources?.externalHazards || []}
              operationalFacilities={operationalFacilities}
              discoveredPlaces={discoveredPlaces}
              onDiscoveredPlacesChange={setDiscoveredPlaces}
              dependencies={dependencies}
              roadDisruptions={roadDisruptions}
              rescueUnits={rescueUnits}
              careClockRecords={careClockRecords}
              careClockAlerts={careClockAlerts}
              initialCareClockView={careGraphCareClockFocus && !isCitizen}
              directoryLoading={directoryLoading}
              directoryError={directoryError}
              onRetryDirectory={() => void handleRetryDirectory()}
              role={role}
              language={language}
              mapsAvailable={mapsAvailable}
              quotaExhausted={quotaExhausted}
              onSelectExistingIncident={handleSelectExistingIncident}
              onAnalyseLocation={handleAnalyseLocation}
              onMoveIncidentPin={handleMoveIncidentPin}
              onPlanTransport={(plan) => {
                setPrefilledTransportPlan(plan);
                setActiveSection('rescuetrack');
              }}
              onRefresh={() => refreshWorkspaceData()}
              onOpenAuthModal={() => handleOpenProfileChooser(true)}
            />
          )}

          {activeSection === 'rescuetrack' && (
            <RescueTrackWorkspace
              language={language}
              activeIncident={activeIncident}
              savedIncidents={savedIncidents}
              sachetAlerts={indiaSources?.matchedIncidentAlerts || []}
              externalHazards={indiaSources?.externalHazards || []}
              operationalFacilities={operationalFacilities}
              discoveredPlaces={discoveredPlaces}
              onDiscoveredPlacesChange={setDiscoveredPlaces}
              roadDisruptions={roadDisruptions}
              requests={rescueRequests}
              units={rescueUnits}
              role={role}
              mapsAvailable={mapsAvailable}
              quotaExhausted={quotaExhausted}
              prefilledTransportPlan={prefilledTransportPlan}
              onClearPrefilledPlan={() => setPrefilledTransportPlan(null)}
              onSelectExistingIncident={handleSelectExistingIncident}
              onCreateIncidentZone={handleAnalyseLocation}
              onMoveIncidentPin={handleMoveIncidentPin}
              formDraft={commandFormDraft}
              onFormDraftChange={setCommandFormDraft}
              onRefresh={() => refreshWorkspaceData()}
              onOpenAuthModal={() => handleOpenProfileChooser(true)}
              onOpenHelplines={() => setHelplinesOpen(true)}
              openRequestSignal={rescueFormSignal}
              openTrackerSignal={rescueTrackerSignal}
            />
          )}

          {activeSection === 'familylink' && (
            <FamilyLinkWorkspace
              activeIncident={activeIncident}
              cases={familyCases}
              candidateSuggestions={familyCandidates}
              role={role}
              language={language}
              mapsAvailable={mapsAvailable}
              quotaExhausted={quotaExhausted}
              onRefresh={() => refreshWorkspaceData()}
              onOpenAuthModal={() => handleOpenProfileChooser(true)}
              openFindFamilySignal={familyIntakeSignal}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsAnalyticsPage
              role={role}
              language={language}
              activeIncident={activeIncident}
              savedIncidents={savedIncidents}
              onSelectExistingIncident={handleSelectExistingIncident}
              mapsAvailable={mapsAvailable}
              quotaExhausted={quotaExhausted}
              indiaSources={indiaSources}
              operationalFacilities={operationalFacilities}
              dependencies={dependencies}
              careClockRecords={careClockRecords}
              careClockAlerts={careClockAlerts}
              rescueRequests={rescueRequests}
              rescueUnits={rescueUnits}
              roadDisruptions={roadDisruptions}
              familyCases={familyCases}
              top10={top10}
              onRefresh={() => refreshWorkspaceData()}
              onOpenAuthModal={() => handleOpenProfileChooser(true)}
            />
          )}
        </InternalLayout>
      )}

      <RoleSelectorModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        authSession={authSession}
        onSessionChanged={handleSessionChanged}
        initialStaffLogin={staffLoginInitial}
        onStartGuidedDemo={handleOpenTryDemoModal}
        onSelectCitizenMode={() => {
          setViewMode('workspace');
          setActiveSection('caregraph');
        }}
      />

      <TryDemoRoleModal
        open={tryDemoModalOpen}
        busy={demoBusy}
        busyRole={tryDemoBusyRole}
        onClose={() => {
          if (!demoBusy) setTryDemoModalOpen(false);
        }}
        onSelectRole={handleStartDemoWithRole}
        onResetDemo={handleResetDemoScenario}
      />

      <IndiaHelplinesModal
        open={helplinesOpen}
        onClose={() => setHelplinesOpen(false)}
        language={language}
      />
    </>
  );
};

export default function App() {
  const { language, setLanguage } = useLanguage();
  const [quotaExhausted, setQuotaExhausted] = useState<boolean>(
    () => Boolean(typeof window !== 'undefined' && window.__surakshaMapsQuotaExhausted)
  );
  const [mapsErrorDetail, setMapsErrorDetail] = useState<string | null>(
    () => (typeof window !== 'undefined' && window.__surakshaMapsErrorDetail) || null
  );

  useEffect(() => {
    const onQuota = () => setQuotaExhausted(true);
    const onMapsErr = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail) setMapsErrorDetail(detail);
    };
    window.addEventListener('suraksha-maps-quota-exhausted', onQuota);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    window.addEventListener('suraksha-maps-error', onMapsErr);
    return () => {
      window.removeEventListener('suraksha-maps-quota-exhausted', onQuota);
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      window.removeEventListener('suraksha-maps-error', onMapsErr);
    };
  }, []);

  const handleMapsApiError = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (
      msg.includes('OverQuota') ||
      msg.includes('QuotaExceeded') ||
      msg.includes('RESOURCE_EXHAUSTED')
    ) {
      window.__surakshaMapsQuotaExhausted = true;
      setQuotaExhausted(true);
      return;
    }
    const detail = msg
      ? `Google Maps JavaScript API could not load (${msg}). Fallback directory remains active.`
      : 'Google Maps JavaScript API could not load. Fallback directory remains active.';
    window.__surakshaMapsErrorDetail = detail;
    setMapsErrorDetail(detail);
  }, []);

  const mapsKeyConfigured = GOOGLE_MAPS_KEY.length > 0;
  const mapsAvailable = mapsKeyConfigured && !quotaExhausted;

  const content = (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <SurakshaAppShellController
          language={language}
          onToggleLanguage={setLanguage}
          quotaExhausted={quotaExhausted}
          mapsAvailable={mapsAvailable}
          mapsErrorDetail={mapsErrorDetail}
        />
      </ToastProvider>
    </MotionConfig>
  );

  if (!mapsKeyConfigured) {
    return content;
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_KEY}
      region="IN"
      language={language}
      libraries={['places', 'marker', 'routes']}
      onError={handleMapsApiError}
    >
      {content}
    </APIProvider>
  );
}
