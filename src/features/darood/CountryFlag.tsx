import React from 'react';
import { SolarIcon } from '../../components/icons/SolarIcons';

interface CountryFlagProps {
  code: string;
  width?: number;
  height?: number;
}

/**
 * Bundled inline SVG country flags so real flags render identically across
 * Windows, Linux, macOS, Android, and iOS without Unicode emoji letter fallbacks
 * or external flag CDNs.
 */
export const CountryFlag: React.FC<CountryFlagProps> = ({ code, width = 20, height = 14 }) => {
  const cc = String(code || '').trim().toUpperCase();

  const wrap = (children: React.ReactNode) => (
    <svg
      width={width}
      height={height}
      viewBox="0 0 30 20"
      aria-hidden="true"
      style={{
        display: 'block',
        flexShrink: 0,
        borderRadius: 2,
        overflow: 'hidden',
      }}
    >
      {children}
    </svg>
  );

  switch (cc) {
    case 'PK':
      return wrap(
        <>
          <rect width="30" height="20" fill="#01411C" />
          <rect width="8" height="20" fill="#FFFFFF" />
          <circle cx="19.5" cy="10" r="5.6" fill="#FFFFFF" />
          <circle cx="21" cy="8.9" r="4.8" fill="#01411C" />
          <polygon points="22.8,5.8 23.4,7.6 25.2,7.6 23.7,8.7 24.3,10.5 22.8,9.4 21.3,10.5 21.9,8.7 20.4,7.6 22.2,7.6" fill="#FFFFFF" />
        </>
      );
    case 'IN':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#FF9933" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#138808" />
          <circle cx="15" cy="10" r="2.2" fill="none" stroke="#000080" strokeWidth="0.7" />
          <circle cx="15" cy="10" r="0.6" fill="#000080" />
        </>
      );
    case 'BD':
      return wrap(
        <>
          <rect width="30" height="20" fill="#006A4E" />
          <circle cx="13.2" cy="10" r="5.6" fill="#F42A41" />
        </>
      );
    case 'ID':
      return wrap(
        <>
          <rect width="30" height="10" fill="#CE1126" />
          <rect y="10" width="30" height="10" fill="#FFFFFF" />
        </>
      );
    case 'MY':
      return wrap(
        <>
          <rect width="30" height="20" fill="#FFFFFF" />
          {[0, 2, 4, 6, 8, 10, 12].map((i) => (
            <rect key={i} y={(i * 20) / 14} width="30" height={20 / 14} fill="#CC0001" />
          ))}
          <rect width="15" height="11.4" fill="#010066" />
          <circle cx="6.8" cy="5.7" r="3.4" fill="#FFCC00" />
          <circle cx="7.9" cy="5.7" r="2.8" fill="#010066" />
          <circle cx="10.8" cy="5.7" r="1.4" fill="#FFCC00" />
        </>
      );
    case 'TR':
      return wrap(
        <>
          <rect width="30" height="20" fill="#E30A17" />
          <circle cx="12.5" cy="10" r="5" fill="#FFFFFF" />
          <circle cx="13.9" cy="10" r="4" fill="#E30A17" />
          <polygon points="18.6,8 19.2,9.6 20.9,9.6 19.5,10.6 20,12.2 18.6,11.2 17.2,12.2 17.7,10.6 16.3,9.6 18,9.6" fill="#FFFFFF" />
        </>
      );
    case 'SA':
      return wrap(
        <>
          <rect width="30" height="20" fill="#006C35" />
          <rect x="7" y="7" width="16" height="2.4" rx="1" fill="#FFFFFF" opacity="0.92" />
          <rect x="8" y="13" width="14" height="1.1" rx="0.5" fill="#FFFFFF" />
          <rect x="19" y="12.2" width="1.2" height="2.7" rx="0.4" fill="#FFFFFF" />
        </>
      );
    case 'AE':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#00732F" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#000000" />
          <rect width="7.5" height="20" fill="#FF0000" />
        </>
      );
    case 'QA':
      return wrap(
        <>
          <rect width="30" height="20" fill="#8A1538" />
          <polygon
            points="0,0 8.5,0 11.2,1.1 8.5,2.2 11.2,3.3 8.5,4.4 11.2,5.6 8.5,6.7 11.2,7.8 8.5,8.9 11.2,10 8.5,11.1 11.2,12.2 8.5,13.3 11.2,14.4 8.5,15.6 11.2,16.7 8.5,17.8 11.2,18.9 8.5,20 0,20"
            fill="#FFFFFF"
          />
        </>
      );
    case 'KW':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#007A3D" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#CE1126" />
          <polygon points="0,0 8,6.67 8,13.33 0,20" fill="#000000" />
        </>
      );
    case 'OM':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#FFFFFF" />
          <rect y="6.67" width="30" height="6.67" fill="#DB161B" />
          <rect y="13.33" width="30" height="6.67" fill="#008000" />
          <rect width="8.5" height="20" fill="#DB161B" />
        </>
      );
    case 'BH':
      return wrap(
        <>
          <rect width="30" height="20" fill="#CE1126" />
          <polygon points="0,0 8.5,0 12.2,2 8.5,4 12.2,6 8.5,8 12.2,10 8.5,12 12.2,14 8.5,16 12.2,18 8.5,20 0,20" fill="#FFFFFF" />
        </>
      );
    case 'EG':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#CE1126" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#000000" />
          <rect x="13.8" y="8.3" width="2.4" height="3.4" rx="0.6" fill="#C09300" />
        </>
      );
    case 'JO':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#000000" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#007A3D" />
          <polygon points="0,0 13,10 0,20" fill="#CE1126" />
          <circle cx="4.3" cy="10" r="1.2" fill="#FFFFFF" />
        </>
      );
    case 'PS':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#000000" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#007A3D" />
          <polygon points="0,0 12,10 0,20" fill="#CE1126" />
        </>
      );
    case 'IQ':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#CE1126" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#000000" />
          <rect x="11" y="9" width="8" height="2" rx="0.5" fill="#007A3D" />
        </>
      );
    case 'SY':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#007A3D" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#000000" />
          <circle cx="10.5" cy="10" r="1.2" fill="#CE1126" />
          <circle cx="15" cy="10" r="1.2" fill="#CE1126" />
          <circle cx="19.5" cy="10" r="1.2" fill="#CE1126" />
        </>
      );
    case 'YE':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#CE1126" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#000000" />
        </>
      );
    case 'SD':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#D21034" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#000000" />
          <polygon points="0,0 11,10 0,20" fill="#007229" />
        </>
      );
    case 'MA':
      return wrap(
        <>
          <rect width="30" height="20" fill="#C1272D" />
          <polygon points="15,6.2 16.4,10.2 20.6,10.2 17.2,12.6 18.5,16.5 15,14.1 11.5,16.5 12.8,12.6 9.4,10.2 13.6,10.2" fill="none" stroke="#006233" strokeWidth="1" />
        </>
      );
    case 'DZ':
      return wrap(
        <>
          <rect width="15" height="20" fill="#006233" />
          <rect x="15" width="15" height="20" fill="#FFFFFF" />
          <circle cx="15" cy="10" r="4.6" fill="#D21034" />
          <circle cx="16.2" cy="10" r="3.6" fill="#FFFFFF" />
          <circle cx="16.5" cy="10" r="1.2" fill="#D21034" />
        </>
      );
    case 'TN':
      return wrap(
        <>
          <rect width="30" height="20" fill="#E70013" />
          <circle cx="15" cy="10" r="5" fill="#FFFFFF" />
          <circle cx="15.2" cy="10" r="3.2" fill="#E70013" />
          <circle cx="16.2" cy="10" r="2.5" fill="#FFFFFF" />
        </>
      );
    case 'GB':
      return wrap(
        <>
          <rect width="30" height="20" fill="#012169" />
          <path d="M0,0 L30,20 M30,0 L0,20" stroke="#FFFFFF" strokeWidth="3.6" />
          <path d="M0,0 L30,20 M30,0 L0,20" stroke="#C8102E" strokeWidth="1.8" />
          <path d="M15,0 V20 M0,10 H30" stroke="#FFFFFF" strokeWidth="5.4" />
          <path d="M15,0 V20 M0,10 H30" stroke="#C8102E" strokeWidth="3" />
        </>
      );
    case 'US':
      return wrap(
        <>
          <rect width="30" height="20" fill="#FFFFFF" />
          {[0, 2, 4, 6, 8, 10, 12].map((i) => (
            <rect key={i} y={(i * 20) / 13} width="30" height={20 / 13} fill="#B22234" />
          ))}
          <rect width="12.5" height={20 * 7 / 13} fill="#3C3B6E" />
          {[2.2, 5.2, 8.2, 11].map((cx) =>
            [2.2, 5.2, 8.2].map((cy) => (
              <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="0.6" fill="#FFFFFF" />
            ))
          )}
        </>
      );
    case 'CA':
      return wrap(
        <>
          <rect width="30" height="20" fill="#FFFFFF" />
          <rect width="7.5" height="20" fill="#FF0000" />
          <rect x="22.5" width="7.5" height="20" fill="#FF0000" />
          <polygon points="15,5 16.4,8.5 19.5,8.2 17.3,10.8 18.2,13.8 15,12.2 11.8,13.8 12.7,10.8 10.5,8.2 13.6,8.5" fill="#FF0000" />
        </>
      );
    case 'DE':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#000000" />
          <rect y="6.67" width="30" height="6.67" fill="#DD0000" />
          <rect y="13.33" width="30" height="6.67" fill="#FFCE00" />
        </>
      );
    case 'FR':
      return wrap(
        <>
          <rect width="10" height="20" fill="#0055A4" />
          <rect x="10" width="10" height="20" fill="#FFFFFF" />
          <rect x="20" width="10" height="20" fill="#EF4135" />
        </>
      );
    case 'NL':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#AE1C28" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#21468B" />
        </>
      );
    case 'BE':
      return wrap(
        <>
          <rect width="10" height="20" fill="#000000" />
          <rect x="10" width="10" height="20" fill="#FDDA24" />
          <rect x="20" width="10" height="20" fill="#EF3340" />
        </>
      );
    case 'IT':
      return wrap(
        <>
          <rect width="10" height="20" fill="#009246" />
          <rect x="10" width="10" height="20" fill="#FFFFFF" />
          <rect x="20" width="10" height="20" fill="#CE2B37" />
        </>
      );
    case 'ES':
      return wrap(
        <>
          <rect width="30" height="5" fill="#AA151B" />
          <rect y="5" width="30" height="10" fill="#F1BF00" />
          <rect y="15" width="30" height="5" fill="#AA151B" />
        </>
      );
    case 'SE':
      return wrap(
        <>
          <rect width="30" height="20" fill="#006AA7" />
          <rect x="8.5" width="4" height="20" fill="#FECC00" />
          <rect y="8" width="30" height="4" fill="#FECC00" />
        </>
      );
    case 'NO':
      return wrap(
        <>
          <rect width="30" height="20" fill="#BA0C2F" />
          <rect x="8" width="5" height="20" fill="#FFFFFF" />
          <rect y="7.5" width="30" height="5" fill="#FFFFFF" />
          <rect x="9.3" width="2.4" height="20" fill="#00205B" />
          <rect y="8.8" width="30" height="2.4" fill="#00205B" />
        </>
      );
    case 'NG':
      return wrap(
        <>
          <rect width="10" height="20" fill="#008751" />
          <rect x="10" width="10" height="20" fill="#FFFFFF" />
          <rect x="20" width="10" height="20" fill="#008751" />
        </>
      );
    case 'ZA':
      return wrap(
        <>
          <rect width="30" height="10" fill="#E03C31" />
          <rect y="10" width="30" height="10" fill="#001489" />
          <polygon points="0,0 13,10 0,20" fill="#000000" />
          <path d="M0,0 L12,10 L0,20 M12,10 H30" stroke="#007749" strokeWidth="4" fill="none" />
        </>
      );
    case 'KE':
      return wrap(
        <>
          <rect width="30" height="6" fill="#000000" />
          <rect y="6" width="30" height="1" fill="#FFFFFF" />
          <rect y="7" width="30" height="6" fill="#BB0000" />
          <rect y="13" width="30" height="1" fill="#FFFFFF" />
          <rect y="14" width="30" height="6" fill="#006600" />
        </>
      );
    case 'TZ':
      return wrap(
        <>
          <polygon points="0,0 30,0 0,20" fill="#1EB53A" />
          <polygon points="30,0 30,20 0,20" fill="#00A3DD" />
          <path d="M0,20 L30,0" stroke="#FCD116" strokeWidth="6.5" />
          <path d="M0,20 L30,0" stroke="#000000" strokeWidth="4.2" />
        </>
      );
    case 'SN':
      return wrap(
        <>
          <rect width="10" height="20" fill="#00853F" />
          <rect x="10" width="10" height="20" fill="#FDEF42" />
          <rect x="20" width="10" height="20" fill="#E31B23" />
          <circle cx="15" cy="10" r="2" fill="#00853F" />
        </>
      );
    case 'GH':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#CE1126" />
          <rect y="6.67" width="30" height="6.67" fill="#FCD116" />
          <rect y="13.33" width="30" height="6.67" fill="#006B3F" />
          <circle cx="15" cy="10" r="2" fill="#000000" />
        </>
      );
    case 'AU':
    case 'NZ':
      return wrap(
        <>
          <rect width="30" height="20" fill="#00008B" />
          <rect width="13" height="10" fill="#012169" />
          <path d="M6.5,0 V10 M0,5 H13" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M6.5,0 V10 M0,5 H13" stroke="#C8102E" strokeWidth="1.2" />
          <circle cx="22.5" cy="6" r="1" fill={cc === 'NZ' ? '#CC142B' : '#FFFFFF'} />
          <circle cx="24" cy="12" r="1.1" fill={cc === 'NZ' ? '#CC142B' : '#FFFFFF'} />
          <circle cx="20.5" cy="14" r="1" fill={cc === 'NZ' ? '#CC142B' : '#FFFFFF'} />
        </>
      );
    case 'AF':
      return wrap(
        <>
          <rect width="10" height="20" fill="#000000" />
          <rect x="10" width="10" height="20" fill="#BF0000" />
          <rect x="20" width="10" height="20" fill="#009900" />
          <circle cx="15" cy="10" r="2.6" fill="#FFFFFF" opacity="0.85" />
        </>
      );
    case 'IR':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#239F40" />
          <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
          <rect y="13.33" width="30" height="6.67" fill="#DA0000" />
          <circle cx="15" cy="10" r="1.8" fill="#DA0000" />
        </>
      );
    case 'UZ':
      return wrap(
        <>
          <rect width="30" height="6.2" fill="#0099B5" />
          <rect y="6.2" width="30" height="0.8" fill="#CE1126" />
          <rect y="7" width="30" height="6" fill="#FFFFFF" />
          <rect y="13" width="30" height="0.8" fill="#CE1126" />
          <rect y="13.8" width="30" height="6.2" fill="#1EB53A" />
        </>
      );
    case 'KZ':
      return wrap(
        <>
          <rect width="30" height="20" fill="#00AFCA" />
          <circle cx="15" cy="10" r="3.6" fill="#FEC50C" />
        </>
      );
    case 'AZ':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#00B5E2" />
          <rect y="6.67" width="30" height="6.67" fill="#EF3340" />
          <rect y="13.33" width="30" height="6.67" fill="#509E2F" />
          <circle cx="14.5" cy="10" r="2.2" fill="#FFFFFF" />
          <circle cx="15.1" cy="10" r="1.7" fill="#EF3340" />
        </>
      );
    case 'RU':
      return wrap(
        <>
          <rect width="30" height="6.67" fill="#FFFFFF" />
          <rect y="6.67" width="30" height="6.67" fill="#0039A6" />
          <rect y="13.33" width="30" height="6.67" fill="#D52B1E" />
        </>
      );
    case 'SG':
      return wrap(
        <>
          <rect width="30" height="10" fill="#EF3340" />
          <rect y="10" width="30" height="10" fill="#FFFFFF" />
          <circle cx="6.5" cy="5" r="3" fill="#FFFFFF" />
          <circle cx="7.4" cy="5" r="2.4" fill="#EF3340" />
        </>
      );
    case 'LK':
      return wrap(
        <>
          <rect width="30" height="20" fill="#FFBE29" />
          <rect x="2" y="2" width="4.5" height="16" fill="#00534E" />
          <rect x="6.5" y="2" width="4.5" height="16" fill="#EB7400" />
          <rect x="12" y="2" width="16" height="16" fill="#8D153A" />
        </>
      );
    case 'MV':
      return wrap(
        <>
          <rect width="30" height="20" fill="#D21034" />
          <rect x="5" y="4" width="20" height="12" fill="#007E3A" />
          <circle cx="15.5" cy="10" r="3.4" fill="#FFFFFF" />
          <circle cx="16.8" cy="10" r="2.8" fill="#007E3A" />
        </>
      );
    case 'BA':
      return wrap(
        <>
          <rect width="30" height="20" fill="#002395" />
          <polygon points="8,0 24,0 24,20" fill="#FECB00" />
        </>
      );
    case 'AL':
      return wrap(
        <>
          <rect width="30" height="20" fill="#E41E20" />
          <circle cx="15" cy="10" r="3.4" fill="#000000" />
        </>
      );
    case 'LB':
      return wrap(
        <>
          <rect width="30" height="5" fill="#EE161F" />
          <rect y="5" width="30" height="10" fill="#FFFFFF" />
          <rect y="15" width="30" height="5" fill="#EE161F" />
          <polygon points="15,6.5 18,13.5 12,13.5" fill="#00A651" />
        </>
      );
    case 'SO':
      return wrap(
        <>
          <rect width="30" height="20" fill="#4189DD" />
          <polygon points="15,5.5 16.3,9.2 20.2,9.2 17,11.5 18.2,15.2 15,12.9 11.8,15.2 13,11.5 9.8,9.2 13.7,9.2" fill="#FFFFFF" />
        </>
      );
    case 'CN':
      return wrap(
        <>
          <rect width="30" height="20" fill="#DE2910" />
          <polygon points="6,3.5 6.8,6 9.4,6 7.3,7.5 8.1,10 6,8.5 3.9,10 4.7,7.5 2.6,6 5.2,6" fill="#FFDE00" />
        </>
      );
    case 'JP':
      return wrap(
        <>
          <rect width="30" height="20" fill="#FFFFFF" />
          <circle cx="15" cy="10" r="5" fill="#BC002D" />
        </>
      );
    case 'BR':
      return wrap(
        <>
          <rect width="30" height="20" fill="#009B3A" />
          <polygon points="15,2.5 27,10 15,17.5 3,10" fill="#FEDF00" />
          <circle cx="15" cy="10" r="3.8" fill="#002776" />
        </>
      );
    case 'PH':
      return wrap(
        <>
          <rect width="30" height="10" fill="#0038A8" />
          <rect y="10" width="30" height="10" fill="#CE1126" />
          <polygon points="0,0 13,10 0,20" fill="#FFFFFF" />
          <circle cx="4.5" cy="10" r="1.8" fill="#FCD116" />
        </>
      );
    case 'TH':
      return wrap(
        <>
          <rect width="30" height="3.33" fill="#A51931" />
          <rect y="3.33" width="30" height="3.33" fill="#F4F5F8" />
          <rect y="6.67" width="30" height="6.67" fill="#2D2A4A" />
          <rect y="13.33" width="30" height="3.33" fill="#F4F5F8" />
          <rect y="16.67" width="30" height="3.33" fill="#A51931" />
        </>
      );
    default:
      return (
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            width,
            height,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <SolarIcon name="globe" weight="LineDuotone" size={14} color="currentColor" />
        </span>
      );
  }
};
