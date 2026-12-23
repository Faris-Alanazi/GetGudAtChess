// The openings he plays with Black, in the order the page shows them.
import type { OpeningDef } from '../types';
import { OPENING as CARO_KANN } from './caro-kann';
import { OPENING as FRENCH } from './french';
import { OPENING as KINGS_INDIAN } from './kings-indian';
import { OPENING as SICILIAN } from './sicilian';
import { OPENING as SLAV } from './slav';
import { OPENING as TWO_KNIGHTS } from './two-knights';

export const BLACK: OpeningDef[] = [CARO_KANN, SICILIAN, FRENCH, SLAV, KINGS_INDIAN, TWO_KNIGHTS];
