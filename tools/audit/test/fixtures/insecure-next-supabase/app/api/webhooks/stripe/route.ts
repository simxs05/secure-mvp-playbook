// Deliberately insecure audit fixture: trusts the body without checking the signature.
export async function POST(req: Request) {
  const event = await req.json();
  if (event.type === "checkout.session.completed") {
    // grant the paid plan...
  }
  return Response.json({ received: true });
}
