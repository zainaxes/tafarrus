import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

// On web, Encore UI uses Plus Jakarta Sans WOFF2 via /fonts/lawaih-fonts.css.
// Loading native display TTF fonts on web wastes cold-load budget.
const nativeDisplayFonts =
  Platform.OS === 'web'
    ? []
    : [
        {
          tafarrusDisplayLight: require('../assets/fonts/spotify-light.ttf'),
          tafarrusDisplayRegular: require('../assets/fonts/spotify-regular.ttf'),
          tafarrusDisplayBold: require('../assets/fonts/spotify-bold.ttf'),
        },
      ];

export default [
  Platform.OS === 'web'
    ? { ionicons: '/fonts/Ionicons.ttf' }
    : Ionicons.font,
  ...nativeDisplayFonts,
];
