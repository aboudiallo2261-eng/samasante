/**
 * Systeme de design SamaSante.
 *
 * Ces jetons sont poses une seule fois, le premier jour, et ne bougent plus.
 * Chaque ecran s'assemble ensuite a partir d'eux : aucune couleur en dur,
 * aucune taille inventee au fil de l'eau.
 *
 * Quatre couleurs semantiques, quatre significations, aucun recouvrement :
 *   sarcelle  structure de rattachement, action, etat valide
 *   violet    evenement ecrit par une AUTRE structure  <- l'idee de la scene 4
 *   ambre     acces temporaire en cours
 *   rouge     acces d'urgence
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        sable: {
          50:  '#FAFAF9',
          100: '#F5F4F2',
          200: '#EDEBE8',
          300: '#E4E1DE',
          400: '#D0CBC6',
          500: '#A8A29E',
          600: '#78716C',
          700: '#57534E',
          800: '#44403C',
          900: '#1C1917',
        },
        sarcelle: {
          50:  '#F0F9F6',
          100: '#DCF0EA',
          200: '#B5E0D4',
          300: '#7FC9B5',
          400: '#3DA890',
          500: '#14856F',
          600: '#0F6B5C',
          700: '#0C5449',
          800: '#083F37',
          900: '#06332C',
        },
        provenance: {
          50:  '#F7F4FE',
          100: '#F1ECFD',
          200: '#E0D5FA',
          400: '#9A78EC',
          600: '#6D3FD4',
          700: '#5A2FB8',
          900: '#33196E',
        },
        urgence: {
          50:  '#FCF0F0',
          100: '#FADEDE',
          200: '#F4BDBF',
          600: '#B4232A',
          700: '#961A20',
          900: '#5C1013',
        },
        session: {
          50:  '#FBF3E4',
          100: '#F7E7C6',
          200: '#EFD293',
          600: '#A8620A',
          700: '#8A4F07',
          900: '#4F2D04',
        },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      fontSize: {
        // Echelle figee. Lisible a cinq metres : le jury regarde un projecteur.
        micro:   ['11px', { lineHeight: '1.4',  letterSpacing: '.1em' }],
        petit:   ['13px', { lineHeight: '1.5' }],
        base:    ['15px', { lineHeight: '1.6' }],
        corps:   ['17px', { lineHeight: '1.65' }],
        section: ['20px', { lineHeight: '1.3',  letterSpacing: '-.01em' }],
        titre:   ['24px', { lineHeight: '1.25', letterSpacing: '-.015em' }],
        display: ['36px', { lineHeight: '1.15', letterSpacing: '-.025em' }],
      },
      borderRadius: {
        carte: '10px',
        champ: '6px',
      },
      boxShadow: {
        carte:    '0 1px 2px rgba(28,25,23,.05), 0 1px 3px rgba(28,25,23,.04)',
        flottant: '0 4px 12px rgba(28,25,23,.10), 0 2px 4px rgba(28,25,23,.06)',
      },
      spacing: {
        barre:    '56px',   // hauteur de la barre de contexte
        telephone: '300px', // largeur du panneau telephone
      },
      keyframes: {
        secousse: {
          '0%, 100%':      { transform: 'translateX(0)' },
          '20%, 60%':      { transform: 'translateX(-5px)' },
          '40%, 80%':      { transform: 'translateX(5px)' },
        },
        apparition: {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        secousse:   'secousse 150ms ease-in-out 1',
        apparition: 'apparition 180ms ease-out 1',
      },
    },
  },
  plugins: [],
};
