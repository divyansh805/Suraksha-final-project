import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FlaskConical,
  KeyRound,
  Languages,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { CenteredModal } from '../ui/CenteredModal';
import { ALL_INDIAN_STATES, STATE_DISTRICT_DIRECTORY } from '../../data/indianStatesDistricts';
import { ROLE_PROFILES } from '../../data/roleProfiles';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateRole } from '../../i18n/translations';
import {
  fetchLocalOperationalFacilities,
  fetchPaginatedFacilities,
  loginStaffAccount,
  logoutStaffAccount,
  registerStaffAccount,
  setupInitialAdmin,
  setupInitialPortalAccount,
} from '../../services/surakshaApi';
import type { AuthSessionState, UserRole } from '../../types/suraksha';

export type PortalLoginMode = 'hospital_staff' | 'rescue_admin' | 'governance';

interface RoleSelectorModalProps {
  open: boolean;
  onClose: () => void;
  authSession: AuthSessionState;
  onSessionChanged: () => Promise<void>;
  initialStaffLogin?: boolean;
  initialPortalMode?: PortalLoginMode;
  onStartGuidedDemo?: () => Promise<void> | void;
  onSelectCitizenMode?: () => void;
}

interface HospitalChoiceOption {
  id: string;
  name: string;
  districtName: string;
  stateName: string;
}

export const RoleSelectorModal: React.FC<RoleSelectorModalProps> = ({
  open,
  onClose,
  authSession,
  onSessionChanged,
  initialStaffLogin = false,
  initialPortalMode = 'hospital_staff',
  onStartGuidedDemo,
  onSelectCitizenMode,
}) => {
  const { language, toggleLanguage, tr } = useLanguage();
  const [showHospitalAuth, setShowHospitalAuth] = useState(initialStaffLogin);
  const [portalMode, setPortalMode] = useState<PortalLoginMode>(initialPortalMode);
  const [tab, setTab] = useState<'login' | 'register' | 'setup_portal'>('login');

  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [requestedRole, setRequestedRole] = useState<UserRole>('hospital_incharge');
  const [organization, setOrganization] = useState('');
  const [hospitalFacilityId, setHospitalFacilityId] = useState('');
  const [stateName, setStateName] = useState('');
  const [districtName, setDistrictName] = useState('');
  const [envPasscode, setEnvPasscode] = useState('');
  const [hospitalOptions, setHospitalOptions] = useState<HospitalChoiceOption[]>([]);
  const [loadingHospitals, setLoadingHospitals] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const portalSetupAvailable = useMemo(() => {
    if (portalMode === 'hospital_staff') return !authSession.hasHospitalStaff;
    if (portalMode === 'rescue_admin') return !authSession.hasRescueAdmin;
    return !authSession.hasInitialAdmin;
  }, [portalMode, authSession.hasHospitalStaff, authSession.hasRescueAdmin, authSession.hasInitialAdmin]);

  useEffect(() => {
    if (open) {
      setShowHospitalAuth(initialStaffLogin);
      setPortalMode(initialPortalMode);
      setErrorMsg(null);
      setSuccessMsg(null);
      setPassword('');
    }
  }, [open, initialStaffLogin, initialPortalMode]);

  useEffect(() => {
    if (tab === 'setup_portal' && !portalSetupAvailable) {
      setTab('login');
    }
  }, [tab, portalSetupAvailable]);

  // Load real hospitals from operational/reference directory when selecting Hospital Staff setup/onboarding
  useEffect(() => {
    if (!open || !showHospitalAuth || portalMode !== 'hospital_staff' || tab === 'login') return;
    if (!stateName) {
      setHospitalOptions([]);
      return;
    }
    let cancelled = false;
    setLoadingHospitals(true);
    Promise.all([
      fetchLocalOperationalFacilities(null).catch(() => ({ facilities: [] })),
      fetchPaginatedFacilities({
        state: stateName,
        district: districtName && districtName !== 'All Districts' ? districtName : undefined,
        limit: 40,
      }).catch(() => ({ items: [] })),
    ])
      .then(([localRes, refRes]) => {
        if (cancelled) return;
        const map = new Map<string, HospitalChoiceOption>();
        for (const f of localRes.facilities) {
          if (f.stateName.toLowerCase() !== stateName.toLowerCase()) continue;
          if (districtName && !f.districtName.toLowerCase().includes(districtName.toLowerCase())) continue;
          map.set(f.id, {
            id: f.id,
            name: f.name,
            districtName: f.districtName,
            stateName: f.stateName,
          });
        }
        for (const item of refRes.items) {
          if (!map.has(item.id)) {
            map.set(item.id, {
              id: item.id,
              name: item.name,
              districtName: item.districtName,
              stateName: item.stateName,
            });
          }
        }
        setHospitalOptions(Array.from(map.values()).slice(0, 50));
      })
      .finally(() => {
        if (!cancelled) setLoadingHospitals(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, showHospitalAuth, portalMode, tab, stateName, districtName]);

  const districtChoices = useMemo(() => {
    if (!stateName) return [];
    return STATE_DISTRICT_DIRECTORY[stateName] || [];
  }, [stateName]);

  const activeUser = authSession.authenticatedUser;
  const activeProfile = ROLE_PROFILES[authSession.activeRole];

  const getRoleClearanceHi = (role: UserRole): string => {
    switch (role) {
      case 'hospital_staff':
        return 'केवल आपके अधिकृत अस्पताल के CareClock कतार, बेड तैयारी और उपचार निरंतरता तक सीमित पहुँच।';
      case 'hospital_incharge':
        return 'अस्पताल संचालन तैयारी सत्यापित करें, उपयोगिता निर्भरता दर्ज करें और रोगी स्थानांतरण की पुष्टि करें।';
      case 'rescue_admin':
        return 'नियुक्त क्षेत्र के सड़क अवरोध सत्यापित करें, वैकल्पिक मार्ग जाँचें और RescueTrack अनुरोध डिस्पैच करें।';
      case 'coordinator':
        return 'CareGraph, CareClock, RescueTrack डिस्पैच और FamilyLink सत्यापन में पूर्ण जिला समन्वय।';
      case 'responder':
        return 'रेस्क्यू यूनिट GPS अपडेट करें, डिस्पैच स्थिति आगे बढ़ाएँ और सड़क बाधाएँ दर्ज करें।';
      case 'admin':
        return 'पूर्ण प्लेटफॉर्म प्रशासन: स्टाफ खाता सक्रियण, डेटा सत्यापन और सिस्टम बैकअप।';
      default:
        return 'स्थानीय आपदा चेतावनी, निकटतम अस्पताल, सड़क स्थिति, बचाव अनुरोध और परिवार खोज सुविधा।';
    }
  };

  const openPortalAuth = (mode: PortalLoginMode) => {
    setPortalMode(mode);
    setShowHospitalAuth(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const canSetup =
      mode === 'hospital_staff'
        ? !authSession.hasHospitalStaff
        : mode === 'rescue_admin'
          ? !authSession.hasRescueAdmin
          : !authSession.hasInitialAdmin;
    setTab(canSetup ? 'setup_portal' : 'login');
    if (mode === 'hospital_staff') setRequestedRole('hospital_staff');
    else if (mode === 'rescue_admin') setRequestedRole('rescue_admin');
    else setRequestedRole('hospital_incharge');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const portalArg =
        portalMode === 'hospital_staff' || portalMode === 'rescue_admin' ? portalMode : undefined;
      await loginStaffAccount(emailOrPhone, password, portalArg);
      setPassword('');
      await onSessionChanged();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Sign-in failed.', 'लॉगिन विफल रहा।'));
    } finally {
      setLoading(false);
    }
  };

  const handleSetupPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      if (portalMode === 'governance') {
        await setupInitialAdmin({
          fullName,
          emailOrPhone,
          password,
          organization: organization || 'District Hospital & EOC Governance',
          stateName: stateName || 'India',
          districtName: districtName || 'All India',
          envPasscode: envPasscode || undefined,
        });
      } else {
        await setupInitialPortalAccount({
          role: portalMode,
          fullName,
          emailOrPhone,
          password,
          organization:
            organization.trim() ||
            (portalMode === 'hospital_staff' ? 'Hospital CareClock Desk' : 'Regional Rescue Command'),
          hospitalFacilityId: portalMode === 'hospital_staff' ? hospitalFacilityId || null : null,
          stateName: stateName || 'India',
          districtName: districtName || (portalMode === 'rescue_admin' ? 'All Districts' : 'District'),
          envPasscode: envPasscode || undefined,
        });
      }
      setPassword('');
      await onSessionChanged();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : tr('Initial portal setup failed.', 'प्रारंभिक पोर्टल सेटअप विफल रहा।')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const targetRole: UserRole =
        portalMode === 'hospital_staff'
          ? 'hospital_staff'
          : portalMode === 'rescue_admin'
            ? 'rescue_admin'
            : requestedRole;
      const res = await registerStaffAccount({
        fullName,
        emailOrPhone,
        password,
        requestedRole: targetRole,
        organization,
        hospitalFacilityId: targetRole === 'hospital_staff' ? hospitalFacilityId || null : null,
        stateName,
        districtName,
      });
      setPassword('');
      setSuccessMsg(
        language === 'hi'
          ? 'पंजीकरण अनुरोध दर्ज हो गया है। लॉगिन करने से पहले एडमिन अनुमोदन आवश्यक है।'
          : res.message
      );
      setTab('login');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Registration failed.', 'पंजीकरण विफल रहा।'));
    } finally {
      setLoading(false);
    }
  };

  const handleLogoutToCitizen = async () => {
    setLoading(true);
    try {
      await logoutStaffAccount();
      await onSessionChanged();
      onSelectCitizenMode?.();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const portalTitle =
    portalMode === 'hospital_staff'
      ? tr('Hospital Staff Login — CareClock Only', 'अस्पताल स्टाफ लॉगिन — केवल CareClock')
      : portalMode === 'rescue_admin'
        ? tr('Rescue Admin Login — Unified Command Center', 'रेस्क्यू एडमिन लॉगिन — एकीकृत कमांड सेंटर')
        : tr('Clinical & EOC Governance Sign-In', 'क्लिनिकल एवं EOC प्रशासन लॉगिन');

  const portalSubtitle =
    portalMode === 'hospital_staff'
      ? tr(
          'Verified hospital staff credentials required · Restricted strictly to your authorised hospital CareClock',
          'सत्यापित अस्पताल स्टाफ विवरण आवश्यक · केवल आपके अधिकृत अस्पताल के CareClock तक सीमित'
        )
      : portalMode === 'rescue_admin'
        ? tr(
            'Verified regional Rescue Admin credentials required · Regional Road Blockages & Incoming Rescue Requests',
            'सत्यापित क्षेत्रीय रेस्क्यू एडमिन विवरण आवश्यक · क्षेत्रीय सड़क अवरोध एवं बचाव अनुरोध'
          )
        : tr(
            'Verified hospital in-charges, district coordinators, and responders',
            'सत्यापित अस्पताल प्रभारी, जिला समन्वयक और फील्ड रिस्पॉन्डर'
          );

  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      busy={loading}
      maxWidthClass="max-w-2xl"
      icon={<ShieldCheck className="w-5 h-5" />}
      headerBadge={
        <button
          type="button"
          onClick={toggleLanguage}
          aria-label={tr('Switch language to Hindi', 'भाषा अंग्रेजी में बदलें')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-bold text-[#102A43] dark:text-white hover:border-[#087E8B] cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5 text-[#087E8B]" />
          <span>{language === 'en' ? 'EN | हिन्दी' : 'हिन्दी | EN'}</span>
        </button>
      }
      title={
        activeUser
          ? tr('Active SURAKSHA Profile', 'सक्रिय SURAKSHA प्रोफ़ाइल')
          : showHospitalAuth
            ? portalTitle
            : tr('Choose Your SURAKSHA Profile', 'अपनी SURAKSHA प्रोफ़ाइल चुनें')
      }
      subtitle={
        activeUser
          ? tr(
              'Role-scoped access · Hospital CareClock & regional dispatch boundaries enforced',
              'भूमिका-सीमित पहुँच · अस्पताल CareClock एवं क्षेत्रीय डिस्पैच सीमाएँ लागू'
            )
          : showHospitalAuth
            ? portalSubtitle
            : tr(
                'Select Citizen for public access or sign in to a verified operational portal',
                'सार्वजनिक उपयोग के लिए नागरिक चुनें या सत्यापित पोर्टल में लॉगिन करें'
              )
      }
    >
      <div className="space-y-5">
          {/* Active authenticated session */}
          {activeUser && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                      {tr('Verified Session', 'सत्यापित सत्र')} · {translateRole(language, authSession.activeRole)}
                    </div>
                    <div className="text-lg font-bold text-[#102A43] dark:text-white mt-0.5">
                      {activeUser.fullName}
                    </div>
                    <div className="text-sm text-slate-600 dark:text-slate-300">
                      {activeUser.organization} · {activeUser.districtName}, {activeUser.stateName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLogoutToCitizen()}
                    disabled={loading}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm font-semibold text-[#D94B4B] hover:border-[#D94B4B] whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{tr('Switch to Citizen Profile', 'नागरिक प्रोफ़ाइल पर जाएँ')}</span>
                  </button>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 pt-2.5 border-t border-slate-200 dark:border-[#234B6E] leading-relaxed">
                  {language === 'hi' ? getRoleClearanceHi(authSession.activeRole) : activeProfile.clearanceSummary}
                </p>
              </div>
            </div>
          )}

          {/* Profile Chooser: Citizen & Verified Operational Portals */}
          {!activeUser && !showHospitalAuth && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Profile 1: Citizen */}
              <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] p-5 flex flex-col justify-between space-y-5 hover:border-[#087E8B] transition-colors">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-[#26966F]/12 text-[#26966F] flex items-center justify-center">
                      <Users className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-semibold text-[#26966F]">
                      {tr('No Sign-In Required', 'लॉगिन आवश्यक नहीं')}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#102A43] dark:text-white">
                      {tr('Citizen', 'नागरिक')}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                      {tr(
                        'Request help, understand local healthcare disruptions and reconnect with your family during emergencies.',
                        'सहायता का अनुरोध करें, स्थानीय स्वास्थ्य बाधाओं को समझें और आपात स्थिति में अपने परिवार से जुड़ें।'
                      )}
                    </p>
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 dark:border-[#1E3A56] text-xs text-slate-600 dark:text-slate-400">
                    {tr(
                      'Access: Unified Command Center · CareGraph · RescueTrack · FamilyLink',
                      'उपलब्ध मॉड्यूल: कमांड सेंटर · CareGraph · RescueTrack · FamilyLink'
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onSelectCitizenMode?.();
                    onClose();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#26966F] hover:bg-[#1f7d5c] text-white text-sm font-bold transition-colors"
                >
                  <span>{tr('Enter as Citizen', 'नागरिक के रूप में प्रवेश करें')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Profile 2: Verified Hospital & Rescue Portals */}
              <div className="rounded-xl border-2 border-[#087E8B] bg-[#F4F7FA] dark:bg-[#0D2134] p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-[#087E8B]/14 text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                      {tr('Verified Credentials Required', 'सत्यापित लॉगिन आवश्यक')}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#102A43] dark:text-white">
                      {tr('Hospital & Rescue Portals', 'अस्पताल एवं रेस्क्यू पोर्टल')}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {tr(
                        'Separate verified logins for hospital CareClock queues and regional rescue dispatch operations.',
                        'अस्पताल CareClock कतारों और क्षेत्रीय बचाव डिस्पैच संचालन के लिए अलग सत्यापित लॉगिन।'
                      )}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => openPortalAuth('hospital_staff')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold transition-colors"
                  >
                    <Clock className="w-4 h-4" />
                    <span>{tr('Hospital Staff Login (CareClock)', 'अस्पताल स्टाफ लॉगिन (CareClock)')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPortalAuth('rescue_admin')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#102A43] hover:bg-[#173B57] text-white text-sm font-bold transition-colors"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    <span>{tr('Rescue Admin Login (Command Center)', 'रेस्क्यू एडमिन लॉगिन (कमांड सेंटर)')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPortalAuth('governance')}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] hover:border-[#087E8B] text-[#102A43] dark:text-slate-200 text-xs font-semibold transition-colors"
                  >
                    <UserCheck className="w-4 h-4 text-[#087E8B]" />
                    <span>{tr('Hospital In-Charge / EOC Governance', 'अस्पताल प्रभारी / EOC प्रशासन')}</span>
                  </button>

                  {onStartGuidedDemo && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        void onStartGuidedDemo();
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] hover:border-[#087E8B] text-[#102A43] dark:text-slate-100 text-xs font-semibold transition-colors"
                    >
                      <FlaskConical className="w-4 h-4 text-[#087E8B]" />
                      <span>{tr('TRY DEMO (Chamoli Flood Scenario)', 'TRY DEMO (चमोली बाढ़ परिदृश्य)')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Portal Sign-In / Initial Claim / Onboarding */}
          {!activeUser && showHospitalAuth && (
            <div className="space-y-4">
              {/* Portal Selector Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]">
                {(
                  [
                    {
                      id: 'hospital_staff',
                      label: tr('Hospital Staff', 'अस्पताल स्टाफ'),
                      sub: tr('CareClock Only', 'केवल CareClock'),
                    },
                    {
                      id: 'rescue_admin',
                      label: tr('Rescue Admin', 'रेस्क्यू एडमिन'),
                      sub: tr('Command Center', 'कमांड सेंटर'),
                    },
                    {
                      id: 'governance',
                      label: tr('Governance / EOC', 'प्रशासन / EOC'),
                      sub: tr('Full Operations', 'पूर्ण संचालन'),
                    },
                  ] as Array<{ id: PortalLoginMode; label: string; sub: string }>
                ).map((p) => {
                  const active = portalMode === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openPortalAuth(p.id)}
                      className={`px-3 py-2.5 rounded-lg text-left transition-colors ${
                        active
                          ? 'bg-[#087E8B] text-white shadow-xs'
                          : 'text-[#102A43] dark:text-slate-200 hover:bg-white dark:hover:bg-[#173B57]'
                      }`}
                    >
                      <div className="text-sm font-bold leading-tight">{p.label}</div>
                      <div className={`text-xs mt-0.5 ${active ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'}`}>
                        {p.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#234B6E] pb-3">
                <div className="flex flex-wrap gap-2">
                  {portalSetupAvailable && (
                    <button
                      type="button"
                      onClick={() => setTab('setup_portal')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold ${
                        tab === 'setup_portal'
                          ? 'bg-[#102A43] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#173B57]'
                      }`}
                    >
                      {portalMode === 'hospital_staff'
                        ? tr('Initial Hospital Staff Setup', 'प्रारंभिक अस्पताल स्टाफ सेटअप')
                        : portalMode === 'rescue_admin'
                          ? tr('Initial Rescue Admin Setup', 'प्रारंभिक रेस्क्यू एडमिन सेटअप')
                          : tr('Initial Governance Setup', 'प्रारंभिक प्रशासन सेटअप')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab('login')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold ${
                      tab === 'login'
                        ? 'bg-[#087E8B] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#173B57]'
                    }`}
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{tr('Sign In', 'लॉगिन')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('register')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold ${
                      tab === 'register'
                        ? 'bg-[#087E8B] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#173B57]'
                    }`}
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{tr('Request Onboarding', 'नया खाता अनुरोध')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowHospitalAuth(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#087E8B]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{tr('All Profiles', 'सभी प्रोफ़ाइल')}</span>
                </button>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-sm font-semibold text-[#D94B4B]">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="p-3.5 rounded-xl bg-[#26966F]/10 border border-[#26966F]/30 text-sm font-semibold text-[#26966F] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {tab === 'setup_portal' && portalSetupAvailable && (
                <form onSubmit={handleSetupPortal} className="space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {portalMode === 'hospital_staff'
                      ? tr(
                          'No Hospital Staff account exists on this instance yet. Claim the initial Hospital Staff account scoped strictly to your hospital.',
                          'इस सिस्टम पर अभी कोई अस्पताल स्टाफ खाता नहीं है। केवल अपने अस्पताल के लिए प्रारंभिक खाता बनाएँ।'
                        )
                      : portalMode === 'rescue_admin'
                        ? tr(
                            'No Rescue Admin account exists on this instance yet. Claim the initial Rescue Admin account scoped to your assigned state or district.',
                            'अभी कोई रेस्क्यू एडमिन खाता नहीं है। अपने राज्य या जिले के लिए प्रारंभिक रेस्क्यू एडमिन खाता बनाएँ।'
                          )
                        : tr(
                            'No administrator exists on this instance yet. Create the initial Hospital / Governance Administrator account to approve staff access.',
                            'अभी कोई एडमिनिस्ट्रेटर खाता नहीं है। स्टाफ अनुमति के लिए प्रारंभिक प्रशासनिक खाता बनाएँ।'
                          )}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={tr('Full Name', 'पूरा नाम')}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={emailOrPhone}
                      onChange={(e) => setEmailOrPhone(e.target.value)}
                      placeholder={tr('Official Email or Phone', 'आधिकारिक ईमेल या फ़ोन')}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={tr('Password (min 8 chars)', 'पासवर्ड (कम से कम 8 अक्षर)')}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />

                    {portalMode === 'governance' ? (
                      <>
                        <input
                          type="text"
                          value={organization}
                          onChange={(e) => setOrganization(e.target.value)}
                          placeholder={tr('Hospital or EOC Name', 'अस्पताल या EOC का नाम')}
                          className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        />
                        <input
                          type="text"
                          value={stateName}
                          onChange={(e) => setStateName(e.target.value)}
                          placeholder={tr('Indian State / UT', 'भारतीय राज्य / केंद्र शासित प्रदेश')}
                          className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        />
                        <input
                          type="text"
                          value={districtName}
                          onChange={(e) => setDistrictName(e.target.value)}
                          placeholder={tr('District', 'जिला')}
                          className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        />
                      </>
                    ) : (
                      <>
                        <select
                          required
                          value={stateName}
                          onChange={(e) => {
                            setStateName(e.target.value);
                            setDistrictName('');
                            setHospitalFacilityId('');
                          }}
                          className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        >
                          <option value="">
                            {portalMode === 'rescue_admin'
                              ? tr('Select Assigned State / UT *', 'निर्धारित राज्य / केंद्र शासित प्रदेश चुनें *')
                              : tr('Select Hospital State / UT *', 'अस्पताल का राज्य / केंद्र शासित प्रदेश चुनें *')}
                          </option>
                          {portalMode === 'rescue_admin' && (
                            <option value="National">{tr('All India (National Scope)', 'संपूर्ण भारत (राष्ट्रीय क्षेत्र)')}</option>
                          )}
                          {ALL_INDIAN_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        {districtChoices.length > 0 ? (
                          <select
                            required
                            value={districtName}
                            onChange={(e) => {
                              setDistrictName(e.target.value);
                              setHospitalFacilityId('');
                            }}
                            className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                          >
                            <option value="">
                              {portalMode === 'rescue_admin'
                                ? tr('Select Assigned District *', 'निर्धारित जिला चुनें *')
                                : tr('Select Hospital District *', 'अस्पताल का जिला चुनें *')}
                            </option>
                            {portalMode === 'rescue_admin' && (
                              <option value="All Districts">{tr('All Districts (Statewide)', 'सभी जिले (राज्यव्यापी)')}</option>
                            )}
                            {districtChoices.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            required
                            value={districtName}
                            onChange={(e) => setDistrictName(e.target.value)}
                            placeholder={
                              portalMode === 'rescue_admin'
                                ? tr('Assigned District (or All Districts)', 'निर्धारित जिला (या All Districts)')
                                : tr('Hospital District', 'अस्पताल का जिला')
                            }
                            className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                          />
                        )}

                        {portalMode === 'hospital_staff' && hospitalOptions.length > 0 && (
                          <select
                            value={hospitalFacilityId}
                            onChange={(e) => {
                              const fid = e.target.value;
                              setHospitalFacilityId(fid);
                              const chosen = hospitalOptions.find((h) => h.id === fid);
                              if (chosen) {
                                setOrganization(chosen.name);
                                if (chosen.districtName) setDistrictName(chosen.districtName);
                              }
                            }}
                            className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                          >
                            <option value="">
                              {loadingHospitals
                                ? tr('Loading regional hospitals...', 'क्षेत्रीय अस्पताल लोड हो रहे हैं...')
                                : tr(
                                    'Pick from verified hospital directory (or type name below)',
                                    'सत्यापित अस्पताल सूची से चुनें (या नीचे नाम लिखें)'
                                  )}
                            </option>
                            {hospitalOptions.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name} ({h.districtName})
                              </option>
                            ))}
                          </select>
                        )}

                        <input
                          type="text"
                          required
                          value={organization}
                          onChange={(e) => {
                            setOrganization(e.target.value);
                            setHospitalFacilityId('');
                          }}
                          placeholder={
                            portalMode === 'hospital_staff'
                              ? tr('Authorised Hospital Name *', 'अधिकृत अस्पताल का नाम *')
                              : tr('Rescue Command / DEOC Organisation *', 'रेस्क्यू कमांड / DEOC संस्थान *')
                          }
                          className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        />
                      </>
                    )}
                  </div>
                  {authSession.adminOverrideEnvEnabled && (
                    <input
                      type="password"
                      required
                      value={envPasscode}
                      onChange={(e) => setEnvPasscode(e.target.value)}
                      placeholder="SURAKSHA_ADMIN_PASSCODE"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#102A43] hover:bg-[#173B57] text-white text-sm font-bold"
                  >
                    {loading
                      ? tr('Creating Account...', 'खाता बनाया जा रहा है...')
                      : portalMode === 'hospital_staff'
                        ? tr('Create Initial Hospital Staff Account', 'प्रारंभिक अस्पताल स्टाफ खाता बनाएँ')
                        : portalMode === 'rescue_admin'
                          ? tr('Create Initial Rescue Admin Account', 'प्रारंभिक रेस्क्यू एडमिन खाता बनाएँ')
                          : tr('Create Initial Governance Account', 'प्रारंभिक प्रशासनिक खाता बनाएँ')}
                  </button>
                </form>
              )}

              {tab === 'login' && (
                <form onSubmit={handleLogin} className="space-y-3.5">
                  <input
                    type="text"
                    required
                    value={emailOrPhone}
                    onChange={(e) => setEmailOrPhone(e.target.value)}
                    placeholder={tr('Official Email or Phone', 'आधिकारिक ईमेल या फ़ोन')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr('Password', 'पासवर्ड')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                  />
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 py-3 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold"
                    >
                      {loading
                        ? tr('Verifying...', 'सत्यापित हो रहा है...')
                        : portalMode === 'hospital_staff'
                          ? tr('Sign In to CareClock Portal', 'CareClock पोर्टल में लॉगिन करें')
                          : portalMode === 'rescue_admin'
                            ? tr('Sign In to Rescue Command Center', 'रेस्क्यू कमांड सेंटर में लॉगिन करें')
                            : tr('Sign In as Hospital / EOC Officer', 'अस्पताल / EOC अधिकारी के रूप में लॉगिन करें')}
                    </button>
                    {portalMode === 'governance' && onStartGuidedDemo && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          void onStartGuidedDemo();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-slate-300 dark:border-[#234B6E] text-sm font-semibold hover:border-[#087E8B]"
                      >
                        <FlaskConical className="w-4 h-4 text-[#087E8B]" />
                        <span>{tr('Training Demo', 'प्रशिक्षण डेमो')}</span>
                      </button>
                    )}
                  </div>
                </form>
              )}

              {tab === 'register' && (
                <form onSubmit={handleRegisterStaff} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={tr('Full Name', 'पूरा नाम')}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={emailOrPhone}
                      onChange={(e) => setEmailOrPhone(e.target.value)}
                      placeholder={tr('Official Email or Phone', 'आधिकारिक ईमेल या फ़ोन')}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={tr('Password (min 8 chars)', 'पासवर्ड (कम से कम 8 अक्षर)')}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    />
                    {portalMode === 'governance' ? (
                      <select
                        value={requestedRole}
                        onChange={(e) => setRequestedRole(e.target.value as UserRole)}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                      >
                        <option value="hospital_incharge">{tr('Hospital Emergency In-charge', 'अस्पताल आपातकालीन प्रभारी')}</option>
                        <option value="coordinator">{tr('Hospital / District Coordinator', 'अस्पताल / जिला समन्वयक')}</option>
                        <option value="responder">{tr('Medical Response Unit', 'मेडिकल रिस्पॉन्स यूनिट')}</option>
                        <option value="hospital_staff">{tr('Hospital Staff', 'अस्पताल स्टाफ')}</option>
                        <option value="rescue_admin">{tr('Rescue Admin', 'रेस्क्यू एडमिन')}</option>
                      </select>
                    ) : (
                      <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-semibold text-[#087E8B] dark:text-[#12A6A0] flex items-center">
                        {tr('Role:', 'भूमिका:')}{' '}
                        {portalMode === 'hospital_staff'
                          ? tr('Hospital Staff (CareClock)', 'अस्पताल स्टाफ (CareClock)')
                          : tr('Rescue Admin (Regional Command)', 'रेस्क्यू एडमिन (क्षेत्रीय कमांड)')}
                      </div>
                    )}

                    <select
                      required
                      value={stateName}
                      onChange={(e) => {
                        setStateName(e.target.value);
                        setDistrictName('');
                        setHospitalFacilityId('');
                      }}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    >
                      <option value="">{tr('Select Indian State / UT *', 'राज्य / केंद्र शासित प्रदेश चुनें *')}</option>
                      {portalMode === 'rescue_admin' && (
                        <option value="National">{tr('All India (National Scope)', 'संपूर्ण भारत (राष्ट्रीय क्षेत्र)')}</option>
                      )}
                      {ALL_INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    {districtChoices.length > 0 ? (
                      <select
                        required
                        value={districtName}
                        onChange={(e) => {
                          setDistrictName(e.target.value);
                          setHospitalFacilityId('');
                        }}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                      >
                        <option value="">{tr('Select District *', 'जिला चुनें *')}</option>
                        {portalMode === 'rescue_admin' && (
                          <option value="All Districts">{tr('All Districts (Statewide)', 'सभी जिले (राज्यव्यापी)')}</option>
                        )}
                        {districtChoices.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={districtName}
                        onChange={(e) => setDistrictName(e.target.value)}
                        placeholder={tr('District *', 'जिला *')}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                      />
                    )}
                  </div>

                  {portalMode === 'hospital_staff' && hospitalOptions.length > 0 && (
                    <select
                      value={hospitalFacilityId}
                      onChange={(e) => {
                        const fid = e.target.value;
                        setHospitalFacilityId(fid);
                        const chosen = hospitalOptions.find((h) => h.id === fid);
                        if (chosen) {
                          setOrganization(chosen.name);
                          if (chosen.districtName) setDistrictName(chosen.districtName);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                    >
                      <option value="">
                        {tr('Pick your hospital from directory (or type below)', 'सूची से अपना अस्पताल चुनें (या नीचे लिखें)')}
                      </option>
                      {hospitalOptions.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} ({h.districtName})
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    type="text"
                    required
                    value={organization}
                    onChange={(e) => {
                      setOrganization(e.target.value);
                      setHospitalFacilityId('');
                    }}
                    placeholder={
                      portalMode === 'hospital_staff'
                        ? tr('Authorised Hospital / CHC Name *', 'अधिकृत अस्पताल / CHC नाम *')
                        : portalMode === 'rescue_admin'
                          ? tr('Regional Rescue Command / DDMA Name *', 'क्षेत्रीय रेस्क्यू कमांड / DDMA नाम *')
                          : tr('Hospital / CHC / EOC *', 'अस्पताल / CHC / EOC *')
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold"
                  >
                    {loading
                      ? tr('Submitting Request...', 'अनुरोध भेजा जा रहा है...')
                      : tr(
                          'Submit Onboarding Request (Admin Activation Required)',
                          'ऑनबोर्डिंग अनुरोध भेजें (एडमिन अनुमोदन आवश्यक)'
                        )}
                  </button>
                </form>
              )}
            </div>
          )}
      </div>
    </CenteredModal>
  );
};
