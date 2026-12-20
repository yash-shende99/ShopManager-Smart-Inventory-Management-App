import Supplier from "../models/supplier.js";
import { unlink } from 'node:fs/promises';
import { paise } from '../money.js';
import { uploadOnCloudinary } from "../config/cloudinary.js";

// Correct controller function signature
const addSupplier = async (req, res) => {  // Make sure to include req and res parameters
  try {
    const owner = req.user.email
    const { supplierName, totalPayment, depositAmount, date } = req.body;
    const imageFile = req.file?.path;
    const total = paise(totalPayment);
    const paid = paise(depositAmount === '' || depositAmount === undefined ? 0 : depositAmount);
    if (!imageFile || typeof supplierName !== 'string' || !supplierName.trim() ||
        !total || paid === null || paid > total || !Number.isFinite(Date.parse(date))) {
      if (imageFile) await unlink(imageFile);
      return res.status(400).json({ success: false, message: 'Invalid supplier, receipt or payment' });
    }

    // Upload image to Cloudinary
    const imageUpload = await uploadOnCloudinary(imageFile);
    if (!imageUpload || !imageUpload.secure_url) {
      return res.status(500).json({ success: false, message: "Failed to upload image" });
    }

    const imageUrl = imageUpload.secure_url;


    const supplierData = new Supplier({
      owner,
      supplierName: supplierName,
      totalPayment: total / 100,
      depositAmount: paid / 100,
      Date: new Date(date),
      imageUrl:imageUrl
    });



    await supplierData.save();

    return res.status(201).json({  // Proper response
      success: true,
      message: "Supplier added successfully",
      data: supplierData
    });

  } catch (error) {
    console.error('Error adding supplier:', error);
    return res.status(500).json({  // Error response
      success: false,
      message: 'Internal server error'
    });
  }
};

const getSupplier = async (req, res) => {
  try {
    const owner = req.user.email;

    // Corrected the find query to search by owner field
    const suppliers = await Supplier.find({ owner });

    return res.status(200).json({
      success: true,
      count: suppliers.length,  // Added count of suppliers
      suppliers
    });

  } catch (error) {
    console.error('Error fetching suppliers:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch suppliers'
    });
  }
};

// Export both functions together
export { addSupplier, getSupplier };
// minor update 5671
