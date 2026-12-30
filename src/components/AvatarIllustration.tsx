import React from 'react';
import { AvatarType, AVATAR_META, normalizeAvatarType } from '../types';
import type { AvatarOutfitTheme } from '../scene/avatar';

interface AvatarIllustrationProps {
  avatarType: AvatarType | string;
  outfitTheme?: AvatarOutfitTheme;
  className?: string;
}

const CINEMA_BG_BY_TYPE: Record<AvatarType, string> = {
  male_1: '#3B1926',
  male_2: '#2D1A28',
  male_3: '#261D36',
  female_1: '#3A1C28',
  female_2: '#2B1925',
  female_3: '#361A2A',
};

const WINTER_PREVIEW_BY_TYPE: Record<
  AvatarType,
  {
    bg: string;
    coat: string;
    scarf: string;
    scarfStripe: string;
    headKind: 'beanie' | 'beret' | 'earmuffs';
    headMain: string;
    headAccent: string;
  }
> = {
  male_1: {
    bg: '#DCE8F5',
    coat: '#B58143',
    scarf: '#BA434B',
    scarfStripe: '#F7EEE2',
    headKind: 'beanie',
    headMain: '#F3E8D8',
    headAccent: '#BA434B',
  },
  male_2: {
    bg: '#D9ECEB',
    coat: '#4B7D6A',
    scarf: '#F6ECDE',
    scarfStripe: '#C95555',
    headKind: 'beanie',
    headMain: '#3B6653',
    headAccent: '#F6ECDE',
  },
  male_3: {
    bg: '#DDE6F2',
    coat: '#4C6887',
    scarf: '#DFA642',
    scarfStripe: '#36475E',
    headKind: 'beanie',
    headMain: '#3B485E',
    headAccent: '#DFA642',
  },
  female_1: {
    bg: '#EFE4EE',
    coat: '#D97D6F',
    scarf: '#F9F1E6',
    scarfStripe: '#D05C69',
    headKind: 'beret',
    headMain: '#C94E5F',
    headAccent: '#FBF4EA',
  },
  female_2: {
    bg: '#DCEEE8',
    coat: '#5A8C6B',
    scarf: '#C94B53',
    scarfStripe: '#F9F2E7',
    headKind: 'earmuffs',
    headMain: '#FAF3E8',
    headAccent: '#C94B53',
  },
  female_3: {
    bg: '#E6E2F5',
    coat: '#9C82BA',
    scarf: '#F8E7C5',
    scarfStripe: '#B56888',
    headKind: 'beret',
    headMain: '#F5E4BE',
    headAccent: '#B58CD4',
  },
};

/**
 * Miniature clay-figure SVG bust illustration for each of the 6 avatar variants.
 * Used in both the 1-click floating avatar picker and the Digital Vote Certificate.
 */
export const AvatarIllustration: React.FC<AvatarIllustrationProps> = ({
  avatarType,
  outfitTheme = 'default',
  className = 'w-12 h-12',
}) => {
  const type = normalizeAvatarType(avatarType);
  const meta = AVATAR_META[type];
  const isCinema = outfitTheme === 'cinema';
  const isWinter = outfitTheme === 'winter';
  const winterSpec = WINTER_PREVIEW_BY_TYPE[type];

  return (
    <svg
      viewBox="0 0 80 80"
      className={className}
      role="img"
      aria-label={meta.fullName}
    >
      {/* Circular background (warm pastel in default, snowy blue in winter, premiere red-carpet spotlight in cinema) */}
      <circle
        cx="40"
        cy="40"
        r="38"
        fill={isCinema ? CINEMA_BG_BY_TYPE[type] : isWinter ? winterSpec.bg : meta.bgSoft}
      />
      {isCinema && (
        <circle cx="40" cy="34" r="28" fill="#FDE68A" opacity="0.11" />
      )}

      {/* Back Hair Layer (rendered behind neck/face for bob, low bun, and long straight hair) */}
      {type === 'female_1' && (
        <>
          <ellipse cx="40" cy="40" rx="22" ry="20" fill={meta.hairColor} />
          <circle cx="22" cy="45" r="7.5" fill={meta.hairColor} />
          <circle cx="58" cy="45" r="7.5" fill={meta.hairColor} />
        </>
      )}

      {type === 'female_2' && (
        <>
          {/* Cute round low bun peeking behind right-lower crown + hair tie */}
          <circle cx="56" cy="46" r="8.5" fill={meta.hairColor} />
          <circle cx="51" cy="45" r="3" fill={isCinema ? '#F4CB58' : '#E8B84B'} />
          <ellipse cx="40" cy="36" rx="19" ry="17" fill={meta.hairColor} />
        </>
      )}

      {type === 'female_3' && (
        <>
          {/* Long straight choco-brown hair flowing softly past shoulders */}
          <path
            d="M19 34 C18 20, 62 20, 61 34 L63 66 C63 72, 17 72, 17 66 Z"
            fill={meta.hairColor}
          />
        </>
      )}

      {/* Shoulders & Outfit Layer */}
      {isCinema ? (
        <>
          {type === 'male_1' && (
            <>
              {/* Classic Midnight Black Tuxedo Jacket */}
              <path
                d="M14 78 C15 61, 24 55, 40 55 C56 55, 65 61, 66 78 Z"
                fill="#181A22"
              />
              {/* Crisp White Dress Shirt V-Bib */}
              <polygon points="32,55 40,75 48,55" fill="#FFFFFF" />
              {/* Satin V-Neck Lapels */}
              <polygon points="28,55 32.5,55 40,75 35.5,75" fill="#2E3342" />
              <polygon points="52,55 47.5,55 40,75 44.5,75" fill="#2E3342" />
              {/* Shirt Stud */}
              <circle cx="40" cy="68" r="1.2" fill="#181A22" />
              {/* Folded White Pocket Square on left chest */}
              <polygon points="48.5,67.5 51.5,63.5 54,67.5" fill="#FFFFFF" />
              <polygon points="51.5,67.5 54,64.2 56,67.5" fill="#F1F5F9" />
              <rect x="48" y="67.2" width="8.5" height="1.8" rx="0.8" fill="#2E3342" />
              {/* Crimson Red 3D Bow Tie */}
              <polygon points="33.5,55.5 39.5,58.5 33.5,61.5" fill="#E0243C" />
              <polygon points="46.5,55.5 40.5,58.5 46.5,61.5" fill="#E0243C" />
              <circle cx="40" cy="58.5" r="2.1" fill="#B91C32" />
            </>
          )}

          {type === 'male_2' && (
            <>
              {/* Cream Ivory White Dinner Jacket */}
              <path
                d="M14 78 C15 61, 24 55, 40 55 C56 55, 65 61, 66 78 Z"
                fill="#F7F2E7"
              />
              {/* Crisp White Shirt V-Bib */}
              <polygon points="32,55 40,75 48,55" fill="#FFFFFF" />
              {/* Contrast Black Satin Lapels */}
              <polygon points="28,55 32.5,55 40,75 35.5,75" fill="#191B24" />
              <polygon points="52,55 47.5,55 40,75 44.5,75" fill="#191B24" />
              <circle cx="40" cy="68" r="1.2" fill="#191B24" />
              {/* Gold Mini Boutonnière (chest corsage) */}
              <circle cx="51.5" cy="65.5" r="2.6" fill="#F4C952" />
              <circle cx="51.5" cy="65.5" r="1.1" fill="#FFFDF8" />
              {/* Classic Black Bow Tie */}
              <polygon points="33.5,55.5 39.5,58.5 33.5,61.5" fill="#181922" />
              <polygon points="46.5,55.5 40.5,58.5 46.5,61.5" fill="#181922" />
              <circle cx="40" cy="58.5" r="2.1" fill="#2A2D3D" />
            </>
          )}

          {type === 'male_3' && (
            <>
              {/* Royal Navy Velvet Tuxedo Jacket */}
              <path
                d="M14 78 C15 61, 24 55, 40 55 C56 55, 65 61, 66 78 Z"
                fill="#1E396D"
              />
              {/* Crisp White Dress Shirt V-Bib */}
              <polygon points="32,55 40,75 48,55" fill="#FFFFFF" />
              {/* Midnight Navy Satin Lapels */}
              <polygon points="28,55 32.5,55 40,75 35.5,75" fill="#112040" />
              <polygon points="52,55 47.5,55 40,75 44.5,75" fill="#112040" />
              {/* Burgundy Cummerbund Peek at lower waist */}
              <path d="M23 74.5 Q40 72.5 57 74.5 L58 78 L22 78 Z" fill="#8F1E36" />
              {/* Gold Pocket Trim */}
              <rect x="48.5" y="66.5" width="7.5" height="1.7" rx="0.8" fill="#F0C862" />
              {/* Champagne Gold Bow Tie */}
              <polygon points="33.5,55.5 39.5,58.5 33.5,61.5" fill="#F0C862" />
              <polygon points="46.5,55.5 40.5,58.5 46.5,61.5" fill="#F0C862" />
              <circle cx="40" cy="58.5" r="2.1" fill="#D4A73E" />
            </>
          )}

          {type === 'female_1' && (
            <>
              {/* Bare Clay Shoulders + Champagne Gold Silk Evening Gown */}
              <path
                d="M16 78 C17 62, 25 56, 40 56 C55 56, 63 62, 64 78 Z"
                fill="#F8D5BC"
              />
              <path
                d="M21 78 C22 64, 28 60, 40 61 C52 60, 58 64, 59 78 Z"
                fill="#F1CF82"
              />
              {/* Cap-sleeve silk puffs */}
              <ellipse cx="22.5" cy="63" rx="4.5" ry="3.2" fill="#F1CF82" />
              <ellipse cx="57.5" cy="63" rx="4.5" ry="3.2" fill="#F1CF82" />
              {/* Cream Silk Sweetheart Trim */}
              <path
                d="M27 61.5 Q33.5 58.5 40 62.5 Q46.5 58.5 53 61.5"
                fill="none"
                stroke="#FFF8E7"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              {/* Mini Pearl Necklace */}
              {[33, 36.5, 40, 43.5, 47].map((px, i) => (
                <circle
                  key={px}
                  cx={px}
                  cy={56.2 + (2 - Math.abs(i - 2)) * 0.9}
                  r="1.45"
                  fill="#FFFDF8"
                />
              ))}
            </>
          )}

          {type === 'female_2' && (
            <>
              {/* Bare Clay Shoulders + Royal Emerald Green Velvet Gown */}
              <path
                d="M16 78 C17 62, 25 56, 40 56 C55 56, 63 62, 64 78 Z"
                fill="#F8D5BC"
              />
              <path
                d="M21 78 C22 64, 28 60, 40 61 C52 60, 58 64, 59 78 Z"
                fill="#15855E"
              />
              <ellipse cx="23" cy="62.5" rx="4.2" ry="3" fill="#15855E" />
              <ellipse cx="57" cy="62.5" rx="4.2" ry="3" fill="#15855E" />
              {/* White/Silver Crystal Necklace + Diamond Drop */}
              <path
                d="M32.5 55.8 Q40 60.2 47.5 55.8"
                fill="none"
                stroke="#E2EEFF"
                strokeWidth="1.6"
              />
              <polygon points="40,57.5 42.3,60.2 40,63 37.7,60.2" fill="#FFFFFF" />
            </>
          )}

          {type === 'female_3' && (
            <>
              {/* Rose Pink Silk Premiere Gown + Blush-Rose Shoulder Shawl */}
              <path
                d="M15 78 C16 61, 25 56, 40 56 C55 56, 64 61, 65 78 Z"
                fill="#E87896"
              />
              {/* Draped Blush-Rose Silk Shoulder Shawl */}
              <path
                d="M16 68 C19 58, 28 56, 40 60 C52 56, 61 58, 64 68 C55 66, 47 67, 40 65 C33 67, 25 66, 16 68 Z"
                fill="#F8B9CA"
              />
              {/* Waist Gold Ribbon Hint */}
              <rect x="25" y="74.5" width="30" height="3" rx="1.2" fill="#F2C85B" />
              {/* Gold Chain + Pearl Pendant Necklace */}
              <path
                d="M33.5 55.5 Q40 60 46.5 55.5"
                fill="none"
                stroke="#F2C85B"
                strokeWidth="1.4"
              />
              <circle cx="40" cy="60.2" r="2.1" fill="#FFFDF8" />
            </>
          )}
        </>
      ) : isWinter ? (
        <>
          {/* Cozy Winter Wool Coat + Wood Toggle + Knit Scarf */}
          <path
            d="M13 78 C14 60, 23 55, 40 55 C57 55, 66 60, 67 78 Z"
            fill={winterSpec.coat}
          />
          <rect x="37" y="66.5" width="6" height="2.4" rx="1.2" fill="#5C3D28" />
          <rect x="37" y="72.5" width="6" height="2.4" rx="1.2" fill="#5C3D28" />
          {/* Plump Knit Scarf Loop + Hanging Tail */}
          <rect x="25.5" y="52.5" width="29" height="8.5" rx="4.2" fill={winterSpec.scarf} />
          <rect x="43" y="57.5" width="7.8" height="15.5" rx="3.5" fill={winterSpec.scarf} />
          <rect x="43" y="67.5" width="7.8" height="2.4" fill={winterSpec.scarfStripe} />
        </>
      ) : type === 'female_2' ? (
        <>
          {/* White long-sleeve shirt base */}
          <path
            d="M14 78 C15 61, 24 55, 40 55 C56 55, 65 61, 66 78 Z"
            fill="#FFFDF8"
          />
          {/* Butter yellow knit vest center */}
          <path
            d="M25 78 L26 57 C30 55.5, 35 55, 40 55 C45 55, 50 55.5, 54 57 L55 78 Z"
            fill={meta.topColor}
          />
          {/* Crisp white shirt collar V */}
          <polygon points="33,55 40,63 47,55" fill="#FFFDF8" />
        </>
      ) : type === 'male_3' ? (
        <>
          {/* Dusty blue cardigan */}
          <path
            d="M14 78 C15 61, 24 55, 40 55 C56 55, 65 61, 66 78 Z"
            fill={meta.topColor}
          />
          {/* Cream inner shirt V-neck strip */}
          <polygon points="33,55 40,71 47,55" fill="#FAF3E7" />
          {/* Cardigan buttons */}
          <circle cx="40" cy="74" r="1.7" fill="#4A4E57" />
        </>
      ) : (
        <>
          {/* Cozy rounded clay sweater / knit dress */}
          <path
            d="M14 78 C15 61, 24 55, 40 55 C56 55, 65 61, 66 78 Z"
            fill={meta.topColor}
          />
          {/* Knit ribbed crew collar */}
          <ellipse cx="40" cy="56.5" rx="9" ry="3.5" fill={meta.accentColor} opacity="0.65" />
          {type === 'male_1' && (
            <>
              <circle cx="40" cy="64" r="1.8" fill="#C48F22" />
              <circle cx="40" cy="71" r="1.8" fill="#C48F22" />
            </>
          )}
          {type === 'female_1' && (
            <>
              <circle cx="35.5" cy="59.5" r="2.1" fill="#F6E2A4" />
              <circle cx="44.5" cy="59.5" r="2.1" fill="#F6E2A4" />
            </>
          )}
          {type === 'female_3' && (
            <path
              d="M32 57 Q40 62 48 57"
              fill="none"
              stroke="#E6D8F6"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
        </>
      )}

      {/* Neck */}
      <rect x="35.5" y="48" width="9" height="9" rx="4" fill="#F2C8AA" />

      {/* Cute Round Ears */}
      <circle cx="22.5" cy="39" r="4" fill="#F8D5BC" />
      <circle cx="57.5" cy="39" r="4" fill="#F8D5BC" />

      {/* Plump Clay Head */}
      <circle cx="40" cy="37" r="17.5" fill="#F8D5BC" />

      {/* Soft Rosy Cheek Blushes */}
      <ellipse cx="29.5" cy="41.5" rx="3.8" ry="2.2" fill="#F29F9F" opacity="0.65" />
      <ellipse cx="50.5" cy="41.5" rx="3.8" ry="2.2" fill="#F29F9F" opacity="0.65" />

      {/* Cute Round Dot Eyes + Tiny White Catchlight */}
      <circle cx="33.5" cy="37.5" r="2.3" fill="#2A1F1A" />
      <circle cx="34.2" cy="36.8" r="0.8" fill="#FFFFFF" />
      <circle cx="46.5" cy="37.5" r="2.3" fill="#2A1F1A" />
      <circle cx="47.2" cy="36.8" r="0.8" fill="#FFFFFF" />

      {/* Gentle Clay Smile */}
      <path
        d="M36.5 43.2 Q40 46 43.5 43.2"
        fill="none"
        stroke="#B66F5D"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* Front Hair / Bangs per Variant */}
      {type === 'male_1' && (
        <path
          d="M22 35 C22 19, 58 19, 58 35 C55 28, 49 27, 45 29 C41 25, 34 26, 30 29 C27 28, 24 30, 22 35 Z"
          fill={meta.hairColor}
        />
      )}

      {type === 'male_2' && (
        <>
          {/* Voluminous parted bangs */}
          <path
            d="M21 36 C20 18, 59 17, 59 36 C56 30, 50 28, 46 31 C45 25, 42 23, 39 24 C36 28, 28 29, 21 36 Z"
            fill={meta.hairColor}
          />
          <circle cx="32" cy="24" r="6" fill={meta.hairColor} />
          <circle cx="49" cy="24.5" r="5.5" fill={meta.hairColor} />
        </>
      )}

      {type === 'male_3' && (
        <>
          {/* Neat dandy short bangs */}
          <path
            d="M22 35 C22 19, 58 19, 58 35 C54 29, 48 27, 42 28 C37 26, 28 28, 22 35 Z"
            fill={meta.hairColor}
          />
          {/* Cute Round Horn-Rimmed Glasses */}
          <circle
            cx="33.5"
            cy="37.5"
            r="5.3"
            fill="rgba(255,255,255,0.18)"
            stroke="#2E2019"
            strokeWidth="1.9"
          />
          <circle
            cx="46.5"
            cy="37.5"
            r="5.3"
            fill="rgba(255,255,255,0.18)"
            stroke="#2E2019"
            strokeWidth="1.9"
          />
          <line x1="38.8" y1="37.5" x2="41.2" y2="37.5" stroke="#2E2019" strokeWidth="1.8" />
          <line x1="22.5" y1="36.8" x2="28.2" y2="37.2" stroke="#2E2019" strokeWidth="1.5" />
          <line x1="51.8" y1="37.2" x2="57.5" y2="36.8" stroke="#2E2019" strokeWidth="1.5" />
        </>
      )}

      {type === 'female_1' && (
        <>
          <path
            d="M21 37 C21 19, 59 19, 59 37 C55 29, 50 28, 45 29 C40 27, 35 27, 31 29 C27 28, 24 31, 21 37 Z"
            fill={meta.hairColor}
          />
          {/* Cinema Premiere Gold & Twin-Pearl Hairpin on bob hair */}
          {isCinema && (
            <>
              <line
                x1="50.5"
                y1="29.5"
                x2="56.8"
                y2="32.2"
                stroke="#F4CB58"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <circle cx="52.3" cy="30.3" r="1.5" fill="#FFFDF8" />
              <circle cx="55.1" cy="31.5" r="1.5" fill="#FFFDF8" />
            </>
          )}
        </>
      )}

      {type === 'female_2' && (
        <>
          <path
            d="M22 36 C22 19, 58 19, 58 36 C54 29, 48 27, 42 28 C36 27, 29 28, 22 36 Z"
            fill={meta.hairColor}
          />
          {/* Cinema Premiere Silver & Gold Mini Tiara perched atop crown */}
          {isCinema && (
            <>
              <path
                d="M31 21.5 Q40 18.5 49 21.5"
                fill="none"
                stroke="#EEF5FF"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <polygon points="37.2,20.2 40,13.8 42.8,20.2" fill="#F5CD5B" />
              <polygon points="33,21.2 34.8,16.8 36.6,21" fill="#EEF5FF" />
              <polygon points="43.4,21 45.2,16.8 47,21.2" fill="#EEF5FF" />
              <circle cx="40" cy="13.5" r="1.4" fill="#FFFFFF" />
            </>
          )}
        </>
      )}

      {type === 'female_3' && (
        <>
          {/* Soft side-swept long straight bangs */}
          <path
            d="M21 38 C21 19, 59 19, 59 38 C55 30, 49 27, 43 26 C38 29, 30 30, 21 38 Z"
            fill={meta.hairColor}
          />
          {/* Subtle long side framing locks */}
          <path d="M21 34 C19 44, 19 54, 23 62 L26 60 C23 52, 23 43, 24 35 Z" fill={meta.hairColor} />
          <path d="M59 34 C61 44, 61 54, 57 62 L54 60 C57 52, 57 43, 56 35 Z" fill={meta.hairColor} />
        </>
      )}

      {/* Winter Headwear Layer (Beanie / Beret / Earmuffs) */}
      {isWinter && winterSpec.headKind === 'beanie' && (
        <>
          <path
            d="M23 26 C24 13, 56 13, 57 26 Z"
            fill={winterSpec.headMain}
          />
          <rect x="22" y="23.5" width="36" height="5.2" rx="2.6" fill={winterSpec.headAccent} />
          <circle cx="40" cy="12.5" r="4" fill={winterSpec.headAccent} />
        </>
      )}
      {isWinter && winterSpec.headKind === 'beret' && (
        <>
          <ellipse
            cx="39"
            cy="19.5"
            rx="17.5"
            ry="6.8"
            transform="rotate(-8 39 19.5)"
            fill={winterSpec.headMain}
          />
          <circle cx="37.5" cy="12.5" r="3.4" fill={winterSpec.headAccent} />
        </>
      )}
      {isWinter && winterSpec.headKind === 'earmuffs' && (
        <>
          <path
            d="M20.5 36 C21 15.5, 59 15.5, 59.5 36"
            fill="none"
            stroke={winterSpec.headAccent}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <ellipse cx="20.5" cy="39" rx="4.6" ry="6.2" fill={winterSpec.headMain} />
          <ellipse cx="59.5" cy="39" rx="4.6" ry="6.2" fill={winterSpec.headMain} />
        </>
      )}
    </svg>
  );
};
