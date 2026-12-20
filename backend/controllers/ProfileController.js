import User from "../models/User.js";




export const ManageProfile=async(req,res)=>{

  try {
     const { phoneNumber, businessName } = req.body;
    const owner=req.user.email;


      const updatedUser = await User.findOneAndUpdate(
        {email :owner}, 
        { phoneNumber, name: businessName }, 
        { new: true, runValidators: true } 
      );

      
      if(!updatedUser) {
        return res.status(404).json({ message: 'User not found' });
      }
          
    res.status(200).json({ message: 'Profile updated successfully', user: updatedUser });
  } catch (error) {
    res.status(500).json({ message: 'Error updating profile' });
  }


};


export const userProfile=async(req,res)=>{
  try {
    const user = await User.findOne({ email: req.user.email });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.status(200).json({ user });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching profile' });
  }
}


// minor update 7581

// minor update 8381
