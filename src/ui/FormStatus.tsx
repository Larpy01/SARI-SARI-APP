/** The line above a save button: what went wrong, or that it was saved. */
export default function FormStatus({ error, done }: { error: string; done: string | false }) {
  if (error)
    return (
      <p role="alert" className="error">
        {error}
      </p>
    )
  return done ? <p role="status">{done}</p> : null
}
