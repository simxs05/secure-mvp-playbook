import Stripe from "stripe";

// Deliberately insecure audit fixture: a (fake) key written in code.
export const stripe = new Stripe("sk_test_FAKE_not_a_real_key_1111");
