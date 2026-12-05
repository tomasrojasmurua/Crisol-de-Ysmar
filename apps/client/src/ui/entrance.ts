/**
 * Vuelve a tocar la animación de entrada de una pantalla (la clase `enter` del CSS): se quita, se
 * fuerza a que el navegador lo note y se pone otra vez. Sin esto, la segunda vez no se anima.
 */
export function replayEntrance(node: HTMLElement): void {
  node.classList.remove('enter');
  void node.offsetWidth;
  node.classList.add('enter');
}
