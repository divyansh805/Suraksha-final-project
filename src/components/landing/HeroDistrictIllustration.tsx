import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLanguage } from '../../i18n/LanguageContext';

export const HeroDistrictIllustration: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const { tr } = useLanguage();

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className="relative w-full select-none"
    >
      {/* Subtle theme-matched ambient teal/navy glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-3xl bg-gradient-to-tr from-[#087E8B]/20 via-[#12A6A0]/12 to-[#102A43]/15 blur-2xl"
      />
      <div className="relative rounded-2xl bg-gradient-to-br from-[#102A43] via-[#143450] to-[#0D2238] border border-[#12A6A0]/35 ring-1 ring-white/10 p-3.5 sm:p-6 shadow-2xl overflow-hidden">
        {/* Subtle technical grid backdrop */}
        <svg
          viewBox="0 0 760 540"
          className="w-full h-auto block"
          role="img"
          aria-label={tr(
            'Isometric vector diagram of a disaster-affected healthcare district connected to the SURAKSHA intelligence layer',
            'SURAKSHA इंटेलिजेंस लेयर से जुड़े आपदा-प्रभावित स्वास्थ्य जिले का आइसोमेट्रिक चित्र'
          )}
        >
          <defs>
            <linearGradient id="isoTerrain" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#173B57" />
              <stop offset="100%" stopColor="#102A43" />
            </linearGradient>
            <linearGradient id="floodWater" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#087E8B" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#12A6A0" stopOpacity="0.32" />
            </linearGradient>
            <linearGradient id="intelPlane" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#12A6A0" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#087E8B" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id="beamGrad" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#12A6A0" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#12A6A0" stopOpacity="0.05" />
            </linearGradient>
          </defs>

          {/* Subtle background dot matrix */}
          <pattern id="dotGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" fill="#E7F0F4" fillOpacity="0.08" />
          </pattern>
          <rect width="760" height="540" fill="url(#dotGrid)" />

          {/* ==================== LAYER 1: PHYSICAL DISTRICT TERRAIN ==================== */}
          <g transform="translate(0, 18)">
            {/* Isometric District Base Diamond */}
            <polygon
              points="380,220 700,350 380,485 60,350"
              fill="url(#isoTerrain)"
              stroke="#2C587C"
              strokeWidth="1.5"
            />
            <polygon
              points="60,350 380,485 380,502 60,367"
              fill="#0B1E31"
            />
            <polygon
              points="700,350 380,485 380,502 700,367"
              fill="#0E263D"
            />

            {/* Isometric Road Grid */}
            <g stroke="#295275" strokeWidth="8" strokeLinecap="round" fill="none">
              <path d="M 165 307 L 540 417" />
              <path d="M 225 418 L 575 300" />
              <path d="M 250 272 L 490 368" />
            </g>
            <g stroke="#427298" strokeWidth="1.2" strokeDasharray="6 6" fill="none" opacity="0.65">
              <path d="M 165 307 L 540 417" />
              <path d="M 225 418 L 575 300" />
            </g>

            {/* Flood-Affected Zone (River Surge & Inundated Corridor) */}
            <motion.path
              d="M 185 352 Q 290 330 375 375 T 555 398 L 490 442 Q 375 430 275 405 Z"
              fill="url(#floodWater)"
              stroke="#12A6A0"
              strokeWidth="1.2"
              strokeOpacity="0.65"
              animate={prefersReduced ? undefined : { opacity: [0.82, 1, 0.82] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
            />
            {/* Flood Ripples */}
            <path d="M 265 378 Q 295 370 325 379" stroke="#E7F0F4" strokeOpacity="0.35" strokeWidth="1.4" fill="none" />
            <path d="M 380 404 Q 415 396 445 406" stroke="#E7F0F4" strokeOpacity="0.35" strokeWidth="1.4" fill="none" />

            {/* Blocked Flooded Road Segment */}
            <path
              d="M 320 385 L 430 349"
              stroke="#D94B4B"
              strokeWidth="4.5"
              strokeDasharray="6 5"
              strokeLinecap="round"
            />
            {/* Blocked Road Marker */}
            <g transform="translate(375, 366)">
              <circle r="11" fill="#D94B4B" stroke="#FFFFFF" strokeWidth="1.5" />
              <path d="M -4 -4 L 4 4 M 4 -4 L -4 4" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
            </g>

            {/* Verified Alternative Bypass Corridor */}
            <motion.path
              d="M 205 318 L 325 278 L 475 322"
              fill="none"
              stroke="#26966F"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <motion.path
              d="M 205 318 L 325 278 L 475 322"
              fill="none"
              stroke="#E7F0F4"
              strokeWidth="2"
              strokeDasharray="6 10"
              strokeLinecap="round"
              animate={prefersReduced ? undefined : { strokeDashoffset: [32, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
            />

            {/* ---------- PHYSICAL ASSET 1: OXYGEN & MEDICAL SUPPLY PLANT (LEFT-TOP) ---------- */}
            <g transform="translate(175, 250)">
              {/* Base pad */}
              <polygon points="0,32 48,14 94,32 48,50" fill="#1C476B" stroke="#3B6E96" strokeWidth="1" />
              {/* Cryogenic Oxygen Tank */}
              <rect x="20" y="-10" width="22" height="36" rx="11" fill="#E7F0F4" stroke="#087E8B" strokeWidth="1.5" />
              <rect x="20" y="3" width="22" height="5" fill="#087E8B" />
              <text x="31" y="20" textAnchor="middle" fill="#102A43" fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                O2
              </text>
              {/* Supply Depot Box */}
              <polygon points="52,10 78,20 78,36 52,26" fill="#234B6E" />
              <polygon points="52,10 68,4 94,14 78,20" fill="#32638C" />
              <polygon points="78,20 94,14 94,30 78,36" fill="#173B57" />
              <text x="48" y="65" textAnchor="middle" fill="#E7F0F4" fontSize="10" fontWeight="600">
                {tr('Oxygen & Supply Hub', 'ऑक्सीजन एवं आपूर्ति केंद्र')}
              </text>
            </g>

            {/* ---------- PHYSICAL ASSET 2: DISTRICT HOSPITAL (RIGHT-CENTER) ---------- */}
            <g transform="translate(465, 252)">
              {/* Hospital Isometric Footprint */}
              <polygon points="0,42 65,16 130,42 65,68" fill="#1F4D73" stroke="#4D84AE" strokeWidth="1" />
              {/* Left wall */}
              <polygon points="16,38 65,58 65,14 16,-6" fill="#F4F7FA" />
              {/* Right wall */}
              <polygon points="65,58 114,38 114,-6 65,14" fill="#D5E3EC" />
              {/* Roof */}
              <polygon points="16,-6 65,-26 114,-6 65,14" fill="#FFFFFF" stroke="#8FB3CC" strokeWidth="1" />
              {/* Windows */}
              <g fill="#173B57" opacity="0.72">
                <polygon points="26,12 36,16 36,24 26,20" />
                <polygon points="44,20 54,24 54,32 44,28" />
                <polygon points="76,24 86,20 86,28 76,32" />
                <polygon points="94,16 104,12 104,20 94,24" />
              </g>
              {/* Medical Cross Sign */}
              <g transform="translate(65, -7)">
                <ellipse cx="0" cy="0" rx="14" ry="8" fill="#087E8B" opacity="0.18" />
                <rect x="-3" y="-7" width="6" height="14" rx="1" fill="#D94B4B" />
                <rect x="-7" y="-3" width="14" height="6" rx="1" fill="#D94B4B" />
              </g>
              <text x="65" y="83" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="700">
                {tr('District Hospital', 'जिला अस्पताल')}
              </text>
            </g>

            {/* ---------- PHYSICAL ASSET 3: PATIENTS & RELIEF CAMP (BOTTOM-LEFT) ---------- */}
            <g transform="translate(152, 344)">
              <polygon points="0,24 38,9 76,24 38,39" fill="#1E4668" stroke="#3B6E96" strokeWidth="1" />
              {/* Relief Tent */}
              <polygon points="14,22 38,4 62,22 38,32" fill="#F28C38" />
              <polygon points="14,22 38,32 38,4 14,22" fill="#DA7827" />
              {/* Patient & Caregiver silhouettes */}
              <circle cx="72" cy="14" r="3.5" fill="#E7F0F4" />
              <rect x="69.5" y="18" width="5" height="9" rx="2" fill="#12A6A0" />
              <circle cx="83" cy="16" r="3.2" fill="#E7F0F4" />
              <rect x="80.5" y="20" width="5" height="8" rx="2" fill="#E7F0F4" />
              <text x="45" y="53" textAnchor="middle" fill="#E7F0F4" fontSize="10" fontWeight="600">
                {tr('Patients & Care Zone', 'रोगी एवं देखभाल क्षेत्र')}
              </text>
            </g>

            {/* ---------- PHYSICAL ASSET 4: RESCUE RESPONDERS & AMBULANCE ---------- */}
            {/* Animated Ambulance along clear bypass */}
            <motion.g
              animate={
                prefersReduced
                  ? undefined
                  : { x: [0, 34, 0], y: [0, -11, 0] }
              }
              transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <g transform="translate(278, 286)">
                <polygon points="0,12 22,3 36,9 14,18" fill="#FFFFFF" stroke="#102A43" strokeWidth="1" />
                <polygon points="0,12 14,18 14,9 0,3" fill="#E7F0F4" />
                <polygon points="14,18 36,9 36,0 14,9" fill="#CBDCE8" />
                <polygon points="0,3 22,-6 36,0 14,9" fill="#FFFFFF" />
                <rect x="19" y="3" width="6" height="2.5" rx="1" fill="#D94B4B" transform="rotate(-21 19 3)" />
                <text x="18" y="-11" textAnchor="middle" fill="#12A6A0" fontSize="9" fontWeight="700">
                  {tr('ALS Unit', 'ALS एम्बुलेंस')}
                </text>
              </g>
            </motion.g>

            {/* Rescue Boat / Responder Team near flood edge */}
            <g transform="translate(468, 384)">
              <polygon points="0,10 28,2 44,10 16,18" fill="#F28C38" stroke="#FFFFFF" strokeWidth="1" />
              <circle cx="17" cy="4" r="3" fill="#FFFFFF" />
              <circle cx="27" cy="3" r="3" fill="#FFFFFF" />
              <text x="22" y="31" textAnchor="middle" fill="#F28C38" fontSize="9.5" fontWeight="600">
                {tr('Rescue Responders', 'बचाव दल')}
              </text>
            </g>
          </g>

          {/* ==================== LAYER 2: DIGITAL DEPENDENCY BEAMS ==================== */}
          <g opacity="0.85">
            {/* Supply Hub -> CareGraph */}
            <line x1="222" y1="258" x2="222" y2="128" stroke="url(#beamGrad)" strokeWidth="2" strokeDasharray="4 4" />
            {/* Hospital -> CareClock */}
            <line x1="530" y1="252" x2="530" y2="112" stroke="url(#beamGrad)" strokeWidth="2" strokeDasharray="4 4" />
            {/* Ambulance -> RescueTrack */}
            <line x1="310" y1="286" x2="365" y2="152" stroke="url(#beamGrad)" strokeWidth="1.8" strokeDasharray="4 4" />
            {/* Relief Zone -> FamilyLink */}
            <line x1="196" y1="358" x2="415" y2="178" stroke="url(#beamGrad)" strokeWidth="1.6" strokeDasharray="4 4" />

            {/* Moving uplink pulses */}
            {!prefersReduced && (
              <>
                <motion.circle
                  cx="222"
                  cy={255}
                  r="3.2"
                  fill="#12A6A0"
                  initial={{ cy: 255, opacity: 0.9 }}
                  animate={{ cy: [255, 130], opacity: [0.9, 0.2] }}
                  transition={{ duration: 2.6, repeat: Infinity, ease: 'easeOut' }}
                />
                <motion.circle
                  cx="530"
                  cy={250}
                  r="3.2"
                  fill="#F28C38"
                  initial={{ cy: 250, opacity: 0.9 }}
                  animate={{ cy: [250, 114], opacity: [0.9, 0.2] }}
                  transition={{ duration: 2.9, delay: 0.6, repeat: Infinity, ease: 'easeOut' }}
                />
              </>
            )}
          </g>

          {/* ==================== LAYER 3: INTELLIGENCE LAYER PLANE ==================== */}
          <motion.g
            animate={prefersReduced ? undefined : { y: [0, -4, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          >
            {/* Isometric Glass Intelligence Plane */}
            <polygon
              points="380,46 655,124 380,206 105,124"
              fill="url(#intelPlane)"
              stroke="#12A6A0"
              strokeOpacity="0.55"
              strokeWidth="1.5"
            />

            {/* Animated Heartbeat / Response Signal Line across Intelligence Plane */}
            <path
              d="M 165 125 L 255 125 L 272 106 L 288 143 L 304 94 L 320 136 L 336 125 L 430 125 L 446 111 L 460 138 L 474 125 L 595 125"
              fill="none"
              stroke="#12A6A0"
              strokeOpacity="0.35"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {!prefersReduced && (
              <motion.path
                d="M 165 125 L 255 125 L 272 106 L 288 143 L 304 94 L 320 136 L 336 125 L 430 125 L 446 111 L 460 138 L 474 125 L 595 125"
                fill="none"
                stroke="#38E0D8"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="90 360"
                animate={{ strokeDashoffset: [450, 0] }}
                transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
              />
            )}

            {/* Slowly moving network connection arcs */}
            <path
              d="M 222 126 Q 375 72 530 112"
              fill="none"
              stroke="#E7F0F4"
              strokeOpacity="0.4"
              strokeWidth="1.4"
              strokeDasharray="4 6"
            />
            <path
              d="M 222 126 Q 300 164 380 168 Q 460 162 530 112"
              fill="none"
              stroke="#F28C38"
              strokeOpacity="0.45"
              strokeWidth="1.4"
              strokeDasharray="4 6"
            />

            {/* Intelligence Node 1: CareGraph */}
            <g transform="translate(222, 126)">
              <circle r="17" fill="#102A43" stroke="#12A6A0" strokeWidth="2" />
              <circle cx="-4" cy="-3" r="2.3" fill="#12A6A0" />
              <circle cx="5" cy="-3" r="2.3" fill="#F28C38" />
              <circle cx="0" cy="5" r="2.3" fill="#FFFFFF" />
              <path d="M -4 -3 L 5 -3 L 0 5 Z" stroke="#12A6A0" strokeWidth="1" fill="none" />
              <text x="0" y="-24" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700">
                CareGraph
              </text>
            </g>

            {/* Intelligence Node 2: CareClock */}
            <g transform="translate(530, 112)">
              <circle r="17" fill="#102A43" stroke="#F28C38" strokeWidth="2" />
              <circle r="8" fill="none" stroke="#F28C38" strokeWidth="1.4" />
              <path d="M 0 -5 L 0 0 L 4 2" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <text x="0" y="-24" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700">
                CareClock
              </text>
            </g>

            {/* Intelligence Node 3: RescueTrack */}
            <g transform="translate(365, 165)">
              <circle r="16" fill="#102A43" stroke="#26966F" strokeWidth="2" />
              <path d="M -5 2 L 0 -6 L 5 2 L 0 0 Z" fill="#26966F" />
              <text x="0" y="29" textAnchor="middle" fill="#E7F0F4" fontSize="10.5" fontWeight="700">
                RescueTrack
              </text>
            </g>

            {/* Intelligence Node 4: FamilyLink */}
            <g transform="translate(424, 80)">
              <circle r="14" fill="#102A43" stroke="#E7F0F4" strokeWidth="1.8" />
              <circle cx="-3" cy="-1" r="2.2" fill="#12A6A0" />
              <circle cx="3" cy="-1" r="2.2" fill="#E7F0F4" />
              <path d="M -5 5 Q 0 1 5 5" stroke="#12A6A0" strokeWidth="1.4" fill="none" />
              <text x="0" y="-20" textAnchor="middle" fill="#E7F0F4" fontSize="10" fontWeight="600">
                FamilyLink
              </text>
            </g>

            {/* Subtle pulsing status beacon on intelligence layer */}
            {!prefersReduced && (
              <motion.circle
                cx="530"
                cy="112"
                r="17"
                fill="none"
                stroke="#F28C38"
                strokeWidth="1.5"
                animate={{ scale: [1, 1.45], opacity: [0.65, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
          </motion.g>

          {/* Layer captions */}
          <text x="26" y="34" fill="#12A6A0" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            {tr(
              'INTELLIGENCE LAYER · DEPENDENCY & CONTINUITY GRAPH',
              'इंटेलिजेंस लेयर · निर्भरता एवं देखभाल निरंतरता ग्राफ़'
            )}
          </text>
          <text x="26" y="520" fill="#8FB3CC" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            {tr(
              'PHYSICAL CORRIDOR · ROADS, HEALTH FACILITIES & FLOOD EXPOSURE',
              'भौतिक कॉरिडोर · सड़कें, स्वास्थ्य केंद्र एवं बाढ़ प्रभाव'
            )}
          </text>
        </svg>
      </div>
    </motion.div>
  );
};
