import type { UserRole } from '../types/suraksha';

export interface DeniedRouteInfo {
  path: string;
  reasonEn: string;
  reasonHi: string;
}

export function evaluatePathAccess(pathname: string, activeRole: UserRole): DeniedRouteInfo | null {
  const cleanPath = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const isRescuePath =
    cleanPath.startsWith('/rescue-admin') ||
    cleanPath.startsWith('/command-center') ||
    cleanPath === '/admin' ||
    cleanPath.startsWith('/admin/');
  const isHospitalPath =
    cleanPath.startsWith('/hospital') ||
    cleanPath.startsWith('/hospital-staff') ||
    cleanPath.startsWith('/careclock');
  const isCitizenModulePath =
    cleanPath.startsWith('/caregraph') ||
    cleanPath.startsWith('/rescuetrack') ||
    cleanPath.startsWith('/familylink') ||
    cleanPath.startsWith('/reports');

  if (activeRole === 'citizen') {
    if (isRescuePath) {
      return {
        path: pathname,
        reasonEn: 'Rescue Admin Command Center routes are restricted to verified Rescue Admin sessions.',
        reasonHi: 'रेस्क्यू एडमिन कमांड सेंटर मार्ग केवल सत्यापित रेस्क्यू एडमिन सत्रों के लिए सीमित हैं।',
      };
    }
    if (isHospitalPath) {
      return {
        path: pathname,
        reasonEn: 'Hospital CareClock routes are restricted to verified Hospital Staff sessions.',
        reasonHi: 'अस्पताल CareClock मार्ग केवल सत्यापित अस्पताल स्टाफ सत्रों के लिए सीमित हैं।',
      };
    }
  } else if (activeRole === 'hospital_staff') {
    if (isRescuePath || isCitizenModulePath) {
      return {
        path: pathname,
        reasonEn: 'Hospital Staff accounts are locked strictly to the Hospital CareClock workspace.',
        reasonHi: 'अस्पताल स्टाफ खाते केवल अस्पताल CareClock कार्यक्षेत्र तक सीमित हैं।',
      };
    }
  } else if (activeRole === 'rescue_admin') {
    if (isHospitalPath || isCitizenModulePath) {
      return {
        path: pathname,
        reasonEn: 'Rescue Admin accounts are locked strictly to the Regional Command Center.',
        reasonHi: 'रेस्क्यू एडमिन खाते केवल क्षेत्रीय कमांड सेंटर तक सीमित हैं।',
      };
    }
  }
  return null;
}
