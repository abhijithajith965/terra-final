// One switch: no VITE_API_URL => in-browser demo data. Set it (even to '') => real backend.
import * as mock from './mockApi';
import * as real from './real';
export const USE_MOCK=import.meta.env.VITE_API_URL===undefined;
const s=USE_MOCK?mock:real;
export const {authService,statusService,sensorService,analyticsService,deviceService,alertService,irrigationService,settingsService,plantHealthService,chatService}=s;
export const mockControl=mock.mockControl;
