import Phaser from 'phaser';
import { createGameConfig } from './config/GameConfig';

const game = new Phaser.Game(createGameConfig('game'));

if (import.meta.env.DEV) {
  // 개발 중 콘솔/자동 테스트에서 접근
  (window as unknown as { __game: Phaser.Game }).__game = game;
}
