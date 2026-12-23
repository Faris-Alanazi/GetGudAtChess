// The openings he plays with White, in the order the page shows them.
import type { OpeningDef } from '../types';
import { OPENING as ALAPIN } from './alapin';
import { OPENING as CARO_ADVANCE } from './caro-advance';
import { OPENING as FRENCH_ADVANCE } from './french-advance';
import { OPENING as PONZIANI } from './ponziani';
import { OPENING as SCANDINAVIAN } from './scandinavian';
import { OPENING as VIENNA } from './vienna';

export const WHITE: OpeningDef[] = [PONZIANI, VIENNA, ALAPIN, FRENCH_ADVANCE, CARO_ADVANCE, SCANDINAVIAN];
