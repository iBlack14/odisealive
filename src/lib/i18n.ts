export type Locale = 'es' | 'en';

export const DICTIONARY: Record<Locale, Record<string, string>> = {
  es: {
    brand: 'Odisea Live',
    navRooms: 'Salas',
    navRecordings: 'Grabaciones e IA',
    navAdmin: 'Administración',
    navBilling: 'Planes y Marca',
    navDevelopers: 'API y Embed',
    signIn: 'Iniciar sesión',
    createOrg: 'Crear organización',
    exploreDemo: 'Entrar al entorno demo',
    joinByCode: 'Unirse con código',
    newRoom: 'Nueva sala',
    joinNow: 'Unirse',
    muteAll: 'Silenciar a todos',
    lockRoom: 'Bloquear sala',
    unlockRoom: 'Desbloquear sala',
    leaveRoom: 'Salir de la sala',
    send: 'Enviar',
    waitingRoom: 'Sala de espera',
    whiteboard: 'Pizarra',
    breakoutRooms: 'Grupos',
    captionsAndAi: 'Subtítulos e IA',
  },
  en: {
    brand: 'Odisea Live',
    navRooms: 'Rooms',
    navRecordings: 'Recordings & AI',
    navAdmin: 'Administration',
    navBilling: 'Billing & Brand',
    navDevelopers: 'API & Embed',
    signIn: 'Sign in',
    createOrg: 'Create organization',
    exploreDemo: 'Enter demo workspace',
    joinByCode: 'Join with code',
    newRoom: 'New room',
    joinNow: 'Join',
    muteAll: 'Mute all',
    lockRoom: 'Lock room',
    unlockRoom: 'Unlock room',
    leaveRoom: 'Leave room',
    send: 'Send',
    waitingRoom: 'Waiting room',
    whiteboard: 'Whiteboard',
    breakoutRooms: 'Breakouts',
    captionsAndAi: 'Captions & AI',
  },
};

export function t(locale: Locale, key: string): string {
  return DICTIONARY[locale]?.[key] ?? DICTIONARY.es[key] ?? key;
}
