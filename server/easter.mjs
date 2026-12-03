// Hidden routes. Nothing here is listed in the man page, the routes list or the 404 text.
// My own teapot, ASCII only.
export const TEAPOT = [
  '            _',
  '          _( )_',
  '     ,---\'-----\'---.',
  '    /                \\__',
  '   (   418           _ )',
  '    \\                /--\'',
  '     `---.------.---\'',
  '         `------\'',
];

export const TEAPOT_STATUS = 418;
export const TEAPOT_REASON = "I'm a teapot";
export const teapotText = () => `${TEAPOT.join('\n')}\n\n418 I'm a teapot — try /projects instead\n`;
export const teapotJson = () => ({ status: TEAPOT_STATUS, error: TEAPOT_REASON });
