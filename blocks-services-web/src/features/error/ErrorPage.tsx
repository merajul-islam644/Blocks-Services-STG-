import { Link } from "react-router-dom";

export function ErrorPage() {
  return (
    <section className="page">
      <h1>Something went wrong</h1>
      <p className="muted">The page you were looking for does not exist, or an error occurred.</p>
      <Link className="btn btn--primary" to="/">
        Go home
      </Link>
    </section>
  );
}
