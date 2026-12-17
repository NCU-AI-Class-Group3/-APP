/** SpaceLab 科學層公開介面（P1D-1／P1D-2）。純函式；不得 import three／React／DOM。 */
export type { LayerMeta, ScienceLevel, SciValue, SourceRef, VerificationStatus } from './types';
export { sci } from './types';
export { SOURCES, type SourceId } from './sources';
export { SUN_CONSTANTS } from './sun/constants';
export { SDO_CHANNELS, SDO_CHANNELS_ACCESSED_ON, sdoChannelByWavelength, type SdoChannel } from './sun/sdoChannels';
export {
  SNODGRASS_ULRICH_1990_DOPPLER,
  advanceLongitudeDeg,
  shearLagDeg,
  siderealPeriodDays,
  siderealRateDegPerDay,
  type RotationProfile,
} from './sun/rotation';
export { DEFAULT_HALE_CONVENTION, followingPolarity, hemisphereOf, leadingPolarity, type HaleConvention, type Hemisphere, type Polarity } from './sun/hale';
export { DEFAULT_JOY_COEFFICIENT, bipoleFootLatitudes, joyTiltDeg } from './sun/joy';
export { DEFAULT_CYCLE_ANCHOR, cycleState, sporerMeanLatitudeDeg, type CycleAnchor, type CycleState } from './sun/cycle';
export {
  icrfToSunBodyMatrix,
  latLonToVec,
  renderYUpToSunBody,
  sunBodyToIcrfMatrix,
  sunBodyToRenderYUp,
  sunPoleIcrf,
  vecToLatLon,
  type Mat3,
} from './sun/frames';
export {
  BURIED_DIPOLE_PEAK_COEFF,
  createBipole,
  createMagneticModel,
  dipoleAxis,
  fieldAt,
  pointDipoleField,
  radialFieldAt,
  type BipoleSource,
  type BipoleSpec,
  type GlobalDipole,
  type MagneticModel,
} from './sun/magnetic';
export {
  dipoleFieldMagnitude,
  dipoleFootLatitudeDeg,
  dipoleLShell,
  dipoleLineError,
  dipoleLineRadius,
  magneticLatitudeDeg,
  type DipoleLineError,
} from './sun/dipoleAnalytic';
export {
  traceFieldLine,
  traceFromFootpoint,
  traceOneWay,
  type FieldLine,
  type FieldLineClass,
  type FootpointLine,
  type OneWayTrace,
  type TerminationReason,
  type TraceOptions,
} from './sun/fieldLine';

// ── SpaceLab Batch A–C 科學層（太陽內部、日球層、地球磁層、粒子、電離層、太空天氣）──
export * as physics from './physics';
export * as interior from './sun/interior';
export * as parker from './heliosphere/parker';
export * as earthDipole from './earth/dipole';
export * as magnetopause from './earth/magnetopause';
export * as aurora from './earth/aurora';
export * as ionosphere from './earth/ionosphere';
export * as boris from './particles/boris';
export * as mirror from './particles/mirror';
export * as swScales from './spaceweather/scales';
export * as dbm from './spaceweather/dbm';
export * as swEvents from './spaceweather/events';
export * as radiation from './sun/radiation';
export * as dst from './spaceweather/dst';
export * as plasma from './plasma';
