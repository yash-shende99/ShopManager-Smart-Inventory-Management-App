import Joi from "joi"; 


const signupValidation = async (req, res, next) => {
  const schema = Joi.object({
    name: Joi.string().min(3).max(100).required(),
    email: Joi.string().email().required(),
    password: Joi.string().min(4).max(100).required(),
    phoneNumber:Joi.string().pattern(/^\d{10}$/).required()
  });

  const { error } = schema.required().validate(req.body); // Destructuring 'error' from validation result

  if (error) {
    return res.status(400).json({
      message: "Bad request",
      error: { message: error.details[0].message }
    });
  }
  next(); // Proceed to the next middleware if no errors
};

// Server-side validation for login
const loginValidation = async (req, res, next) => {
  const schema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(4).max(100).required(),
  });

  const { error } = schema.required().validate(req.body); // Destructuring 'error' from validation result

  
  if (error) {
    return res.status(400).json({
      message: "Bad request",
      error: { message: error.details[0].message }
    });
  }
  next(); // Proceed to the next middleware if no errors
};

export default { signupValidation, loginValidation };
