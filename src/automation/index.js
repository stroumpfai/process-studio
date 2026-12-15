// diagram-js module of the automation features (design.md §6).

import AutomationService from './AutomationService.js';
import AnnotationSync from './AnnotationSync.js';
import { LevelPopupProvider, StudioContextPad, LevelKeys } from './ui.js';

export default {
  __init__: ['automationService', 'annotationSync', 'levelPopupProvider', 'studioContextPad', 'levelKeys'],
  automationService: ['type', AutomationService],
  annotationSync: ['type', AnnotationSync],
  levelPopupProvider: ['type', LevelPopupProvider],
  studioContextPad: ['type', StudioContextPad],
  levelKeys: ['type', LevelKeys]
};
