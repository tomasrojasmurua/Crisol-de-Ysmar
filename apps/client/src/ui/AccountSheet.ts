import { formatBackupCode } from '@crisol/protocol';
import type { Account } from '../platform/account';
import type { ProfileBackup } from '../platform/backup';
import { el, query } from './dom';
import { MENU_ICONS } from './menuIcons';

/**
 * Tu cuenta: una llave chica arriba a la derecha del menú y una ventana con tu usuario, cuándo
 * se guardó tu progreso, tu código de recuperación (sin él a la vista en el menú, que las
 * capturas se comparten) y "Cerrar sesión". Ver docs/cuentas.md.
 */
export class AccountSheet {
  private readonly card: HTMLButtonElement;
  private readonly cardName: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly who: HTMLElement;
  private readonly status: HTMLElement;
  private readonly codeRow: HTMLElement;
  private readonly codeText: HTMLElement;
  private readonly copy: HTMLButtonElement;
  private readonly makeCode: HTMLButtonElement;
  private readonly codeMessage: HTMLElement;
  private readonly leave: HTMLButtonElement;
  private readonly confirm: HTMLElement;
  private readonly confirmText: HTMLElement;

  constructor(
    side: HTMLElement,
    overlayParent: HTMLElement,
    private readonly account: Account,
    private readonly backup: ProfileBackup,
  ) {
    this.card = el('button', 'menu-home menu-backup');
    this.card.type = 'button';
    this.card.innerHTML = `
      ${MENU_ICONS.key}
      <span class="menu-home-text"><strong>Tu cuenta</strong><span class="menu-account-name"></span></span>`;
    this.card.addEventListener('click', () => this.open());
    side.append(this.card);
    this.cardName = query(this.card, '.menu-account-name');

    this.sheet = el('div', 'home-invite backup-sheet');
    this.sheet.hidden = true;
    this.sheet.setAttribute('role', 'dialog');
    this.sheet.setAttribute('aria-label', 'Tu cuenta');
    this.sheet.innerHTML = `
      <div class="home-invite-card backup-card">
        <header class="home-invite-head">
          <h2>Tu cuenta</h2>
          <button type="button" class="grimoire-card-close" aria-label="Cerrar">×</button>
        </header>
        <p class="home-invite-why account-who"></p>
        <p class="backup-status"></p>
        <section class="backup-restore">
          <p class="backup-restore-title">Si olvidas tu contraseña, la cambias con este código.
            Guárdalo y no lo compartas.</p>
          <div class="backup-code-row account-code-known">
            <strong class="backup-code"></strong>
            <button type="button" class="secondary backup-copy">Copiar</button>
          </div>
          <div class="backup-code-row">
            <button type="button" class="secondary account-make-code">Crear un código</button>
          </div>
          <p class="backup-message account-code-message" role="status"></p>
        </section>
        <section class="backup-restore">
          <div class="home-invite-actions">
            <button type="button" class="secondary account-leave">Cerrar sesión</button>
          </div>
          <div class="backup-confirm" hidden>
            <p class="backup-confirm-text"></p>
            <div class="home-invite-actions">
              <button type="button" class="secondary backup-cancel">Cancelar</button>
              <button type="button" class="primary account-leave-yes"><span>Cerrar sesión</span></button>
            </div>
          </div>
        </section>
      </div>`;
    overlayParent.append(this.sheet);
    this.who = query(this.sheet, '.account-who');
    this.status = query(this.sheet, '.backup-status');
    this.codeRow = query(this.sheet, '.account-code-known');
    this.codeText = query(this.sheet, '.backup-code');
    this.copy = query(this.sheet, '.backup-copy');
    this.makeCode = query(this.sheet, '.account-make-code');
    this.codeMessage = query(this.sheet, '.account-code-message');
    this.leave = query(this.sheet, '.account-leave');
    this.confirm = query(this.sheet, '.backup-confirm');
    this.confirmText = query(this.sheet, '.backup-confirm-text');

    query(this.sheet, '.grimoire-card-close').addEventListener('click', () => this.close());
    this.sheet.addEventListener('click', (event) => {
      if (event.target === this.sheet) this.close();
    });
    this.copy.addEventListener('click', () => void this.copyCode());
    this.makeCode.addEventListener('click', () => void this.createCode());
    this.leave.addEventListener('click', () => this.askLeave());
    query(this.sheet, '.backup-cancel').addEventListener('click', () => this.reset());
    query(this.sheet, '.account-leave-yes').addEventListener('click', () => void this.logOut());
    backup.onChange = () => this.refresh();
    this.refresh();
  }

  open(): void {
    this.reset();
    this.refresh();
    this.sheet.hidden = false;
    // Si el progreso cambió hace poco, se guarda ya, para que el estado sea el de ahora.
    void this.backup.sync();
  }

  close(): void {
    this.sheet.hidden = true;
  }

  get isOpen(): boolean {
    return !this.sheet.hidden;
  }

  /** Vuelve a leer el usuario (después de entrar). */
  refresh(): void {
    const name = this.account.username;
    this.cardName.textContent = name;
    this.who.textContent = `Entraste como ${name}. Tu progreso se guarda solo en tu cuenta.`;
    const savedAt = this.backup.savedAt;
    this.status.textContent = savedAt
      ? `Guardado ${describeWhen(Date.now() - savedAt)}.`
      : 'Se guardará apenas haya conexión.';
    const known = this.account.knowsCode;
    this.codeRow.hidden = !known;
    this.makeCode.hidden = known;
    this.codeText.textContent = known ? formatBackupCode(this.backup.code) : '';
    if (!known && !this.codeMessage.textContent) {
      this.codeMessage.textContent =
        'Tu código está en el celular donde creaste la cuenta. Si no lo tienes, crea uno nuevo (el anterior deja de servir).';
    }
  }

  private reset(): void {
    this.confirm.hidden = true;
    this.leave.hidden = false;
    this.codeMessage.textContent = '';
  }

  private async createCode(): Promise<void> {
    this.makeCode.disabled = true;
    this.codeMessage.textContent = 'Creando…';
    const code = await this.account.newRecoveryCode();
    this.makeCode.disabled = false;
    if (!code) {
      this.codeMessage.textContent = 'No pudimos conectarnos. Inténtalo de nuevo.';
      return;
    }
    this.backup.useCode(code);
    this.codeMessage.textContent = '';
    this.refresh();
  }

  private async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(formatBackupCode(this.backup.code));
      this.copy.textContent = 'Copiado';
    } catch {
      // Sin portapapeles (algunos navegadores): se selecciona para copiarlo a mano.
      const range = document.createRange();
      range.selectNodeContents(this.codeText);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }
    setTimeout(() => {
      this.copy.textContent = 'Copiar';
    }, 2000);
  }

  private askLeave(): void {
    this.leave.hidden = true;
    this.confirmText.textContent =
      'Tu hechicero queda guardado en tu cuenta y se borra de este celular. Para volver a jugar aquí tendrás que entrar de nuevo.';
    this.confirm.hidden = false;
  }

  private async logOut(): Promise<void> {
    this.confirmText.textContent = 'Guardando lo último…';
    if (!(await this.backup.sync())) {
      this.confirmText.textContent =
        'No pudimos guardar lo último que hiciste. Revisa tu señal antes de cerrar sesión.';
      return;
    }
    await this.account.logOut();
    // El juego se abre de nuevo, sin nada, en la puerta de entrada.
    location.reload();
  }
}

/** "hace un momento", "hace 5 minutos", "hace 2 horas", "hace 3 días". */
export function describeWhen(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return minutes === 1 ? 'hace 1 minuto' : `hace ${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'hace 1 hora' : `hace ${hours} horas`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}
