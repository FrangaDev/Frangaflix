// @ts-check
/**
 * Crea una instancia aislada de Passwords.
 * @returns {object} API pública de la funcionalidad.
 */
export function createPasswords() {
  const eye =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="password-eye-slash" d="m3 3 18 18"/></svg>';
  function field(name, label, autocomplete = 'new-password', minimum = 6) {
    return `<label>${label}<span class="password-field"><input name="${name}" type="password" autocomplete="${autocomplete}" required minlength="${minimum}" maxlength="256"><button type="button" class="password-eye" aria-label="Mostrar ${label.toLowerCase()}" aria-pressed="false">${eye}</button></span></label>`;
  }
  function bind(root) {
    for (const button of root.querySelectorAll('.password-eye'))
      button.onclick = () => {
        const input = button.previousElementSibling,
          show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(show));
        button.setAttribute(
          'aria-label',
          (show ? 'Ocultar ' : 'Mostrar ') +
            input.closest('label').firstChild.textContent.trim().toLowerCase(),
        );
      };
    for (const form of root.querySelectorAll('form')) {
      const confirmation = form.elements.confirmPassword;
      if (confirmation) {
        const check = () =>
          confirmation.setCustomValidity(
            confirmation.value !== form.elements.password.value
              ? 'Las contraseñas no coinciden.'
              : '',
          );
        confirmation.addEventListener('input', check);
        form.elements.password.addEventListener('input', check);
      }
      form.addEventListener('reset', () => resetVisibility(form));
    }
  }
  function resetVisibility(root) {
    for (const button of root.querySelectorAll('.password-eye')) {
      button.previousElementSibling.type = 'password';
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute(
        'aria-label',
        button.getAttribute('aria-label').replace(/^Ocultar /, 'Mostrar '),
      );
    }
    for (const input of root.querySelectorAll('input')) input.setCustomValidity('');
  }
  function matches(form) {
    const input = form.elements.confirmPassword;
    input.setCustomValidity(
      input.value === form.elements.password.value ? '' : 'Las contraseñas no coinciden.',
    );
    return form.reportValidity();
  }
  return { field, bind, matches, resetVisibility };
}
