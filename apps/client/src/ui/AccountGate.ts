import { ACCOUNT_LIMITS, formatBackupCode, normalizeBackupCode } from '@crisol/protocol';
import type { Account, AccountResult } from '../platform/account';
import type { ProfileBackup } from '../platform/backup';
import { el, query } from './dom';

type Mode = 'create' | 'enter' | 'recover';

/**
 * La puerta del Crisol: en la pantalla de carga, quien no tiene sesión en este celular entra con
 * su cuenta o se crea una (ver docs/cuentas.md). No se puede cerrar: para jugar hace falta cuenta.
 * La carga sigue por detrás, así que al entrar el menú ya está listo.
 *
 * Abre en "Entrar". Tres modos en el mismo cuadro, para que quepa a 844×390 aun con el teclado abierto:
 * - Crear cuenta (con "¿No tienes cuenta? Créala"): nombre y contraseña. El progreso que ya hay en este celular queda en la
 *   cuenta; o, con el código de respaldo, se trae el hechicero de otro celular.
 * - Entrar: nombre y contraseña. El progreso de la cuenta reemplaza al de este celular.
 * - Recuperar: nombre, código de recuperación y contraseña nueva.
 */
export class AccountGate {
  private readonly root: HTMLElement;
  private readonly form: HTMLFormElement;
  private readonly title: HTMLElement;
  private readonly why: HTMLElement;
  private readonly username: HTMLInputElement;
  private readonly password: HTMLInputElement;
  private readonly codeRow: HTMLElement;
  private readonly code: HTMLInputElement;
  private readonly bringToggle: HTMLButtonElement;
  private readonly submit: HTMLButtonElement;
  private readonly message: HTMLElement;
  private readonly switchA: HTMLButtonElement;
  private readonly switchB: HTMLButtonElement;
  private mode: Mode = 'create';
  /** Si al crear la cuenta se trae el hechicero de otro celular con su código. */
  private bring = false;
  private busy = false;
  /** Se llama al entrar sin tener que recargar (la cuenta se creó con lo de este celular). */
  onDone: () => void = () => {};

  constructor(
    parent: HTMLElement,
    private readonly account: Account,
    private readonly backup: ProfileBackup,
    /** El nombre del hechicero de este celular ('' si todavía no hay). */
    private readonly heroName: () => string,
  ) {
    this.root = el('div', 'home-invite account-gate');
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    // Se ve como la pantalla de carga (el Crisol pintado y el logo): cuando la carga termina y
    // se desvanece, queda esta, igual pero con el ingreso en vez de la barra.
    this.root.innerHTML = `
      <img class="account-logo" src="/logo.webp" alt="Crisol de Ysmar" width="658" height="288" />
      <form class="home-invite-card account-card" novalidate>
        <header class="home-invite-head"><h2 class="account-title"></h2></header>
        <p class="home-invite-why account-why"></p>
        <div class="account-fields">
          <label class="account-field">
            <span>Usuario</span>
            <input type="text" name="username" class="account-input" autocomplete="username"
              autocapitalize="off" spellcheck="false" maxlength="${ACCOUNT_LIMITS.usernameMax}" />
          </label>
          <label class="account-field">
            <span class="account-password-label">Contraseña</span>
            <input type="password" name="password" class="account-input"
              maxlength="${ACCOUNT_LIMITS.passwordMax}" />
          </label>
        </div>
        <label class="account-field account-code-row" hidden>
          <span class="account-code-label">Código</span>
          <input type="text" name="code" class="account-input account-code" maxlength="16"
            autocomplete="off" autocapitalize="characters" spellcheck="false"
            placeholder="XXXX-XXXX-XXXX" />
        </label>
        <p class="backup-message account-message" role="status"></p>
        <div class="home-invite-actions">
          <button type="submit" class="primary account-submit"><span></span></button>
        </div>
        <div class="account-switch">
          <button type="button" class="account-link account-bring"></button>
          <button type="button" class="account-link account-switch-a"></button>
          <button type="button" class="account-link account-switch-b"></button>
        </div>
      </form>`;
    parent.append(this.root);
    this.form = query<HTMLFormElement>(this.root, 'form');
    this.title = query(this.root, '.account-title');
    this.why = query(this.root, '.account-why');
    this.username = query<HTMLInputElement>(this.root, 'input[name="username"]');
    this.password = query<HTMLInputElement>(this.root, 'input[name="password"]');
    this.codeRow = query(this.root, '.account-code-row');
    this.code = query<HTMLInputElement>(this.root, 'input[name="code"]');
    this.bringToggle = query(this.root, '.account-bring');
    this.submit = query(this.root, '.account-submit');
    this.message = query(this.root, '.account-message');
    this.switchA = query(this.root, '.account-switch-a');
    this.switchB = query(this.root, '.account-switch-b');

    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.send();
    });
    this.bringToggle.addEventListener('click', () => {
      this.bring = !this.bring;
      this.render();
      if (this.bring) this.code.focus();
    });
    this.switchA.addEventListener('click', () =>
      this.setMode(this.mode === 'create' ? 'enter' : 'create'),
    );
    this.switchB.addEventListener('click', () =>
      this.setMode(this.mode === 'recover' ? 'enter' : 'recover'),
    );
    for (const input of [this.username, this.password, this.code]) {
      input.addEventListener('input', () => {
        this.message.textContent = '';
      });
    }
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Abre la puerta en "Entrar": quien no tiene cuenta toca "Crear cuenta". */
  show(): void {
    this.setMode('enter');
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
    for (const input of [this.username, this.password, this.code]) input.blur();
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.bring = false;
    this.password.value = '';
    this.code.value = '';
    this.message.textContent = '';
    this.render();
  }

  private render(): void {
    const hero = this.heroName();
    const mode = this.mode;
    this.title.textContent =
      mode === 'create'
        ? 'Crea tu cuenta'
        : mode === 'enter'
          ? 'Entra al Crisol'
          : 'Recupera tu cuenta';
    this.why.textContent =
      mode === 'enter'
        ? 'Con tu cuenta, tu hechicero te sigue a cualquier celular.'
        : mode === 'recover'
          ? 'Escribe tu código de recuperación (12 letras, como K7QF-M9XA-2RHT) y elige una contraseña nueva.'
          : this.bring
            ? 'Escribe el código de respaldo del celular donde está tu hechicero.'
            : hero
              ? `${hero} y todo su progreso quedarán guardados en tu cuenta.`
              : 'Elige un nombre de usuario y una contraseña. Con ellos entras desde cualquier celular.';
    this.password.autocomplete = mode === 'enter' ? 'current-password' : 'new-password';
    query(this.root, '.account-password-label').textContent =
      mode === 'recover' ? 'Contraseña nueva' : 'Contraseña';
    const withCode = mode === 'recover' || (mode === 'create' && this.bring);
    this.codeRow.hidden = !withCode;
    query(this.root, '.account-code-label').textContent =
      mode === 'recover' ? 'Código de recuperación' : 'Código de respaldo';
    this.bringToggle.hidden = mode !== 'create';
    this.bringToggle.textContent = this.bring
      ? hero
        ? `Mejor guardar a ${hero}`
        : 'Mejor un hechicero nuevo'
      : 'Traer mi hechicero de otro celular';
    query(this.submit, 'span').textContent =
      mode === 'create' ? 'Crear cuenta' : mode === 'enter' ? 'Entrar' : 'Cambiar contraseña';
    this.switchA.textContent =
      mode === 'create' ? '¿Ya tienes cuenta? Entra' : '¿No tienes cuenta? Créala';
    this.switchB.textContent = mode === 'recover' ? 'Volver a entrar' : 'Olvidé mi contraseña';
    this.switchB.hidden = mode === 'create';
  }

  /** Revisa lo escrito antes de mandarlo; devuelve el problema o null. */
  private problem(): string | null {
    const name = this.username.value.trim();
    if ([...name].length < ACCOUNT_LIMITS.usernameMin) {
      return `El usuario necesita al menos ${ACCOUNT_LIMITS.usernameMin} letras.`;
    }
    if ([...this.password.value].length < ACCOUNT_LIMITS.passwordMin) {
      return `La contraseña necesita al menos ${ACCOUNT_LIMITS.passwordMin} letras o números.`;
    }
    if (!this.codeRow.hidden && !normalizeBackupCode(this.code.value)) {
      return 'El código son 12 letras y números, como K7QF-M9XA-2RHT.';
    }
    return null;
  }

  private async send(): Promise<void> {
    if (this.busy) return;
    const problem = this.problem();
    if (problem) {
      this.message.textContent = problem;
      return;
    }
    this.busy = true;
    this.submit.disabled = true;
    this.message.textContent = this.mode === 'create' ? 'Creando tu cuenta…' : 'Entrando…';
    for (const input of [this.username, this.password, this.code]) input.blur();
    const typedCode = normalizeBackupCode(this.code.value);
    const username = this.username.value;
    const password = this.password.value;
    let result: AccountResult;
    if (this.mode === 'enter') {
      result = await this.account.logIn(username, password);
    } else if (this.mode === 'recover') {
      result = await this.account.recover(username, typedCode ?? '', password);
    } else {
      const code = this.bring && typedCode ? typedCode : this.backup.code;
      result = await this.account.create(username, password, code, this.bring);
    }
    this.busy = false;
    this.submit.disabled = false;
    if (result.kind !== 'ok') {
      this.message.textContent = this.explain(result);
      return;
    }
    // El código escrito es el de recuperación de la cuenta: este celular lo recuerda.
    if (typedCode) this.backup.useCode(typedCode);
    if (result.reload) {
      this.message.textContent = 'Trayendo a tu hechicero…';
      // Todo (Grimorio, perfil, tutorial…) se lee al abrir: se abre de nuevo con lo traído.
      location.reload();
      return;
    }
    this.hide();
    void this.backup.sync();
    this.onDone();
  }

  private explain(result: Exclude<AccountResult, { kind: 'ok' }>): string {
    switch (result.kind) {
      case 'invalid':
        return 'Revisa el usuario: solo letras, números, espacios y guiones.';
      case 'taken':
        return 'Ese nombre de usuario ya existe. Prueba con otro.';
      case 'wrong':
        return this.mode === 'recover'
          ? 'El usuario o el código no coinciden.'
          : 'El usuario o la contraseña no coinciden.';
      case 'missing':
        return `No encontramos un hechicero con el código ${formatBackupCode(
          normalizeBackupCode(this.code.value) ?? '',
        )}.`;
      case 'locked':
        return `Demasiados intentos. Prueba de nuevo en ${
          result.minutes === 1 ? '1 minuto' : `${result.minutes} minutos`
        }.`;
      case 'offline':
        return 'No pudimos conectarnos. Revisa tu señal e inténtalo de nuevo.';
    }
  }
}
