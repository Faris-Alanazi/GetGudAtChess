// Which tools the coach has in which kind of talk. A tool that is offered must exist; one that would spoil a talk is not offered.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CoachMode } from '../../src/coach/protocol';
import { SPOT_ORDER } from '../../src/eval/spots';
import { setDataDir } from './data';
import { setAppRoot } from './env';
import { newSession } from './session';
import { talkOf } from './talkTools';
import { toolDefsFor } from './toolDefs';
import { runTool } from './tools';

let dir = '';
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'coach-tool-defs-'));
  setAppRoot(fileURLToPath(new URL('../..', import.meta.url)));
  setDataDir(dir);
});
afterAll(() => {
  setDataDir(null);
  rmSync(dir, { recursive: true, force: true });
});

const names = (mode: CoachMode) => toolDefsFor(mode).map((t) => t.name);
const propsOf = (mode: CoachMode, name: string) => Object.keys((toolDefsFor(mode).find((t) => t.name === name)!.input_schema.properties ?? {}) as object);
/** What the coach may know about him is the same in every talk with no surprise left in it. */
const ABOUT_HIM = ['get_player_file', 'get_skill_details', 'get_evaluation', 'find_games', 'find_mistakes', 'get_opening'];
const POSITION = ['evaluate_position', 'evaluate_move', 'list_threats', 'attackers', 'read_move'];

describe('the tools of a talk', () => {
  it('every one of them can be run', async () => {
    for (const mode of ['review', 'position', 'play', 'talk'] as const) {
      const s = newSession(`tool-defs-${mode}`, undefined, 'test');
      const more = mode === 'talk' ? talkOf(s).tools : {};
      // the hint in a running game belongs to its turn: playTurn.test.ts
      for (const name of names(mode).filter((t) => t !== 'what_to_look_at')) {
        const out = await runTool({ s, engine: { analyse: async () => [], close: () => {} }, emit: () => {} }, name, {}, more);
        expect(out.content, `${mode}: ${name}`).not.toMatch(/There is no tool called/);
      }
    }
  });

  it('everything about him is there in every talk', () => {
    for (const mode of ['review', 'position', 'play', 'talk'] as const) expect(names(mode), mode).toEqual(expect.arrayContaining([...ABOUT_HIM, ...POSITION]));
  });

  it('a lesson has no list of his games and no overview: they would tell what comes later in this one', () => {
    expect(names('lesson')).toEqual(expect.arrayContaining(['find_mistakes', 'get_skill_details', 'show_line', 'lesson_step', ...POSITION]));
    for (const t of ['find_games', 'get_game_overview', 'ask_question', 'save_drill']) expect(names('lesson'), t).not.toContain(t);
  });

  it('an open talk has no board: a position is shown beside the words, and nothing else moves or draws', () => {
    expect(names('talk')).toEqual(expect.arrayContaining(['show_position', 'get_game_overview', 'get_move_details']));
    for (const t of ['go_to_move', 'show_line', 'draw', 'clear_drawings', 'ask_question', 'save_drill', 'add_note', 'lesson_step']) expect(names('talk'), t).not.toContain(t);
    for (const mode of ['review', 'position', 'play'] as const) expect(names(mode)).not.toContain('show_position');
  });

  it('a position of the Board page and a game in progress: nothing of a saved game', () => {
    for (const mode of ['position', 'play'] as const) {
      expect(names(mode)).toEqual(expect.arrayContaining(['draw', 'clear_drawings']));
      for (const t of ['go_to_move', 'show_line', 'get_move_details', 'ask_question', 'save_drill', 'add_note', 'lesson_step']) expect(names(mode), `${mode}: ${t}`).not.toContain(t);
    }
  });

  it('what was before belongs to an open talk and to one about a saved game', () => {
    for (const mode of ['review', 'position', 'lesson', 'talk', 'play'] as const) expect(names(mode).includes('get_history'), mode).toBe(mode === 'talk' || mode === 'review');
  });

  it('a hint for the next move is there in a running game only', () => {
    for (const mode of ['review', 'position', 'lesson', 'talk', 'play'] as const) expect(names(mode).includes('what_to_look_at'), mode).toBe(mode === 'play');
  });

  it('only in an open talk the coach says which game it means, and which side he has', () => {
    for (const t of ['get_game_overview', 'get_move_details']) {
      expect(propsOf('talk', t)).toContain('game_id');
      expect(propsOf('review', t)).not.toContain('game_id');
    }
    for (const t of POSITION) {
      expect(propsOf('talk', t), t).toEqual(expect.arrayContaining(['fen', 'he_plays']));
      expect(propsOf('position', t), t).not.toContain('he_plays');
    }
  });

  it('are written the way the model needs them: one name once, nothing beside the fields that are there', () => {
    for (const mode of ['review', 'position', 'play', 'lesson', 'talk'] as const) {
      expect(new Set(names(mode)).size).toBe(names(mode).length);
      for (const t of toolDefsFor(mode)) {
        expect(t.input_schema, t.name).toMatchObject({ type: 'object', additionalProperties: false });
        expect(t.description!.length, t.name).toBeGreaterThan(20);
        const props = Object.keys((t.input_schema.properties ?? {}) as object);
        for (const r of (t.input_schema.required ?? [])) expect(props, t.name).toContain(r);
      }
    }
  });

  it('find_mistakes names every kind of mistake the app knows', () => {
    const kind = (toolDefsFor('talk').find((t) => t.name === 'find_mistakes')!.input_schema.properties as Record<string, { enum: string[]; description: string }>).kind;
    expect(kind.enum).toEqual(SPOT_ORDER);
    expect(kind.description).toContain('safe.fork: Allowing a fork');
  });
});
