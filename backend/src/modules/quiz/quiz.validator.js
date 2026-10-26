import { z } from 'zod';

// BE-3: this rule used to live inline in `submitQuiz` as
// `if (!answers || !Array.isArray(answers))`. It is expressed here so the module
// uses the same validation mechanism as auth, lecture, semester and subject.
//
// The rule is unchanged — a body whose `answers` is absent or not an array is
// rejected with 400. What changed is the message, which now carries the
// `Validation Error:` prefix every other validated route already produces.
//
// Ordering is preserved: the inline check ran before the quiz was loaded and
// before ownership was resolved, and middleware runs before the controller, so
// nothing about the sequence of checks moves.
export const submitQuizSchema = z.object({
    body: z.object({
        answers: z.array(z.any(), { invalid_type_error: 'Invalid answers payload' })
    })
});
