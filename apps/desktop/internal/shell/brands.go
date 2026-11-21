package shell

import "github.com/egoist/mygo/ui"

// Harness brand marks. OMP uses its gradient pi favicon; Pi uses the
// three-colour geometric mark from pi.dev/logo-auto.svg. Both are MIT
// licensed and shown in their own colours inside the sidebar.
var (
	ompBrand = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="omp-brand" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ed4abf"/><stop offset=".5" stop-color="#9b4dff"/><stop offset="1" stop-color="#5ad8e6"/></linearGradient></defs><path fill="url(#omp-brand)" d="M14 16h36v8H40v32h-8V24h-6v22h-8V24h-4z"/></svg>`))
	piBrand  = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><path fill="#F09082" d="M165.29 165.29H517.36V400H400V282.65H165.29Z"/><path fill="#4D9ABF" d="M165.29 282.65H282.65V400H400V517.36H282.65V634.72H165.29Z"/><path fill="#F1BE58" d="M517.36 400H634.72V634.72H517.36Z"/></svg>`))
)

func ompIcon(c *ui.Context) ui.Element {
	return ui.Image(c, ompBrand).Size(14, 14).Label("OMP")
}

func piIcon(c *ui.Context) ui.Element {
	return ui.Image(c, piBrand).Size(14, 14).Label("Pi")
}
