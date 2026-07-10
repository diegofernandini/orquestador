import UserModel from '../models/UserModel.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

export const register = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) return res.status(400).json({ message: "Username and Password are required." });

    const existingUser = await UserModel.findOne({ username });
    
    if(existingUser){
      return res.status(409).json({message: "This user already exists"});
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const newUser = new UserModel({
      username,
      password: hashedPassword
    });

    await newUser.save();

    const token = jwt.sign(
        { userId: newUser._id },
        process.env.JWT_SECRET_KEY,
        {
          expiresIn: '365d',
        }
      );

    res.json({token});
  } catch (error) {
    console.error(error.message);
    res.status(500).send('Server error');
  }
};

export const login = async (req, res) => {
  try{
    const {username, password} = req.body;

    if(!username || !password){
      return res.status(400).json({
        message:"Username and Password are required"
      });
    }

    const user = await UserModel.findOne({ username });

    if (!user) 
      return res.status(401).json({message: "Invalid credentials"});

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if(isPasswordValid === false)
      return res.status(401).json({message: "Invalid credentials"});
    
    const token = jwt.sign(
      {
          userId:user._id
      },
      process.env.JWT_SECRET_KEY,
      {expiresIn:'365d'}
  );

  res.json({token});
} catch (error){
  console.error(error.message);
  res.status(500).send('Server error');
}
};
