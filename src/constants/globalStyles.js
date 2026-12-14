import colors from './colors';
import fonts from './fonts';
import { Z_INDEX } from '../theme/zIndex';

// define space grid
// /////////////////////////////////////////////////////////////////////////////
// some people use 8pt grid, some 5pt
// this is setting one place then done
const spaceGrid = 8;

const spaceHalf = Math.ceil(spaceGrid / 2);
const space1 = spaceGrid;
const space2 = spaceGrid * 2;
const space3 = spaceGrid * 3;
const space4 = spaceGrid * 4;
const space6 = spaceGrid * 6;
const space8 = spaceGrid * 8;
const space11 = spaceGrid * 11;
const space16 = spaceGrid * 16;

export default {
  activeOpacity: 0.7,
  container: {
    backgroundColor: colors.blackBg,
    flex: 1
  },
  containerAbsolute: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    zIndex: Z_INDEX.PLAYER_BAR
  },

  // flex
  // ///////////////////////////////////////////////////////////////////////////
  flexCenter: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  flexRow: {
    flexDirection: 'row'
  },
  flexRowCenterAlign: {
    alignItems: 'center',
    flexDirection: 'row'
  },
  flexRowCenter: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center'
  },
  flexRowSpace: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  flex3: { flex: 3 },
  flex4: { flex: 4 },
  flex5: { flex: 5 },

  // text
  // ///////////////////////////////////////////////////////////////////////////
  textDisplay10: { fontFamily: fonts.tafarrusDisplayRegular, fontSize: 10 },
  textDisplay12: { fontFamily: fonts.tafarrusDisplayRegular, fontSize: 12 },
  textDisplay14: { fontFamily: fonts.tafarrusDisplayRegular, fontSize: 14 },
  textDisplay16: { fontFamily: fonts.tafarrusDisplayRegular, fontSize: 16 },
  textDisplay18: { fontFamily: fonts.tafarrusDisplayRegular, fontSize: 18 },
  textDisplayBold12: { fontFamily: fonts.tafarrusDisplayBold, fontSize: 12 },
  textDisplayBold16: { fontFamily: fonts.tafarrusDisplayBold, fontSize: 16 },
  textDisplayBold18: { fontFamily: fonts.tafarrusDisplayBold, fontSize: 18 },
  textDisplayBold20: { fontFamily: fonts.tafarrusDisplayBold, fontSize: 20 },
  textDisplayBold22: { fontFamily: fonts.tafarrusDisplayBold, fontSize: 22 },
  textDisplayBold24: { fontFamily: fonts.tafarrusDisplayBold, fontSize: 24 },

  // spacers
  // ///////////////////////////////////////////////////////////////////////////
  spacer1: { height: space1 },
  spacer2: { height: space2 },
  spacer3: { height: space3 },
  spacer4: { height: space4 },
  spacer6: { height: space6 },
  spacer8: { height: space8 },
  spacer11: { height: space11 },
  spacer16: { height: space16 },

  spacer1W: { width: space1 },
  spacer2W: { width: space2 },
  spacer3W: { width: space3 },

  // margins
  // ///////////////////////////////////////////////////////////////////////////
  mB1: { marginBottom: space1 },
  mB2: { marginBottom: space2 },
  mB3: { marginBottom: space3 },

  mL1: { marginStart: space1 },
  mL2: { marginStart: space2 },
  mL3: { marginStart: space3 },

  mR1: { marginEnd: space1 },
  mR2: { marginEnd: space2 },
  mR3: { marginEnd: space3 },

  mTHalf: { marginTop: spaceHalf },
  mT1: { marginTop: space1 },
  mT2: { marginTop: space2 },
  mT3: { marginTop: space3 },

  mH1: { marginHorizontal: space1 },
  mH2: { marginHorizontal: space2 },
  mH3: { marginHorizontal: space3 },

  mV1: { marginVertical: space1 },
  mV2: { marginVertical: space2 },
  mV3: { marginVertical: space3 },

  // paddings
  // ///////////////////////////////////////////////////////////////////////////
  pHalf: { padding: spaceHalf },
  p1: { padding: space1 },
  p2: { padding: space2 },
  p3: { padding: space3 },

  pB1: { paddingBottom: space1 },
  pB2: { paddingBottom: space2 },
  pB3: { paddingBottom: space3 },

  pL1: { paddingStart: space1 },
  pL2: { paddingStart: space2 },
  pL3: { paddingStart: space3 },

  pR1: { paddingEnd: space1 },
  pR2: { paddingEnd: space2 },
  pR3: { paddingEnd: space3 },

  pT1: { paddingTop: space1 },
  pT2: { paddingTop: space2 },
  pT3: { paddingTop: space3 },

  pHHalf: { paddingHorizontal: spaceHalf },
  pH1: { paddingHorizontal: space1 },
  pH2: { paddingHorizontal: space2 },
  pH3: { paddingHorizontal: space3 }
};
