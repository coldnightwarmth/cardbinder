import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../../vendor/three.module.min.js';

const source = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');

function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from);
  return source.slice(from, to);
}

function opacityContext() {
  const binderCardMeshByPosition = new Map();
  const context = vm.createContext({
    THREE, ACTIVE_COLLECTION_ID: "cardnft2", CARDS: [],
    BINDER_CARD_LOAD_FADE_MS: 280,
    BINDER_CARD_PLACEHOLDER_OPACITY: 0.24,
    binderCardMeshByPosition,
    clamp: (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value)),
    isShowroomCardHeld: () => false,
    getBinderUnloadedCardOpacity: pageOpacity => pageOpacity * 0.24,
  });
  vm.runInContext(section(
    'function getBinderCardRenderedOpacity(',
    'function getBinderUnloadedCardOpacity(',
  ), context);
  return context;
}

test('paired binder cells create reverse card backs for both page faces', () => {
  const pageSource = section('function createBinderPage(', 'function addClearBinderPageBacking(');
  assert.match(pageSource, /frontCardIndex,\s*-1,\s*backOffset,\s*frontOffset/);
  assert.match(pageSource, /backCardIndex,\s*1,\s*frontOffset,\s*backOffset/);
});

test('reverse card backs only appear after their source card has loaded', () => {
  const context = opacityContext();
  const reverseBack = {
    userData: {
      binderBackRevealPosition: 8,
      binderBackSourcePosition: 1,
    },
  };

  assert.equal(context.getBinderBackRevealOpacity(reverseBack, 0.75, 100), 0);
  context.binderCardMeshByPosition.set(1, {
    userData: {
      binderCard: true,
      cardIndex: 2,
      textureLoaded: false,
      textureLoadFailed: false,
    },
  });
  assert.equal(context.getBinderBackRevealOpacity(reverseBack, 0.75, 100), 0);
  context.binderCardMeshByPosition.get(1).userData.textureLoaded = true;
  assert.equal(context.getBinderBackRevealOpacity(reverseBack, 0.75, 100), 0.75);
  context.binderCardMeshByPosition.get(1).userData.textureLoadFailed = true;
  assert.equal(context.getBinderBackRevealOpacity(reverseBack, 0.75, 100), 0);
});

test('loading fronts stay visible until the reverse-side card is ready', () => {
  const context = opacityContext();
  const reverseBack = {
    userData: {
      binderBackRevealPosition: 8,
      binderBackSourcePosition: 1,
    },
  };
  const loadingFront = { userData: { binderReverseBackMesh: reverseBack } };

  assert.equal(context.getBinderLoadingCardOpacity(loadingFront, 0.75), 0.18);
  context.binderCardMeshByPosition.set(1, {
    userData: {
      binderCard: true,
      cardIndex: 2,
      textureLoaded: true,
      textureLoadFailed: false,
    },
  });
  assert.equal(context.getBinderLoadingCardOpacity(loadingFront, 0.75), 0);
});

test('ready reverse card backs fade away as loaded front artwork fades in', () => {
  const context = opacityContext();
  const reverseBack = {
    userData: {
      binderBackRevealPosition: 2,
      binderBackSourcePosition: 1,
    },
  };
  context.binderCardMeshByPosition.set(1, {
    userData: {
      binderCard: true,
      cardIndex: 3,
      textureLoaded: true,
      textureLoadFailed: false,
    },
  });
  const coveringCard = {
    userData: {
      binderCard: true,
      cardIndex: 4,
      textureLoaded: true,
      textureLoadFailed: false,
      textureFadeComplete: false,
      textureFadeStartedAt: 100,
      textureFadeStartOpacity: 0,
    },
  };
  context.binderCardMeshByPosition.set(2, coveringCard);
  let previous = 0;
  for (let now = 100; now <= 380; now += 14) {
    const front = context.getBinderCardRenderedOpacity(coveringCard, 1, now);
    const back = context.getBinderBackRevealOpacity(reverseBack, 1, now);
    assert.equal(front + back, 1);
    assert.ok(front >= previous && front - previous < 0.08);
    previous = front;
  }
  assert.equal(coveringCard.userData.textureFadeComplete, true);
  assert.equal(context.getBinderBackRevealOpacity(reverseBack, 1, 400), 0);
});
